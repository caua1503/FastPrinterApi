from http import HTTPStatus

import pytest
import pytest_asyncio
import redis.asyncio as redis
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.helpers.database_helper import get_redis_client
from app.main import app
from app.models.history_model import AlertHistory
from app.models.printer_model import Printer

EXPECTED_PUBLIC_FIELDS = {
    "name",
    "brand",
    "model",
    "department_name",
    "status_name",
    "last_refill",
    "last_maintenance",
    "last_check",
}
FORBIDDEN_PUBLIC_FIELDS = {"ip", "host_name", "id", "supply_id", "description", "qr_token"}
MAX_REQUESTER_NAME_LEN = 100
MAX_NOTES_LEN = 500


@pytest_asyncio.fixture
async def test_redis(client_redis):
    client = redis.Redis(
        host=client_redis.get_container_host_ip(),
        port=client_redis.get_exposed_port(6379),
        decode_responses=True,
    )
    try:
        yield client
    finally:
        await client.aclose()


@pytest_asyncio.fixture(autouse=True)
async def clear_qr_rate_limit_keys(test_redis: redis.Redis):
    keys = await test_redis.keys("qr_req:*")
    if keys:
        await test_redis.delete(*keys)
    yield
    keys = await test_redis.keys("qr_req:*")
    if keys:
        await test_redis.delete(*keys)


class _BrokenRedis:
    @staticmethod
    async def get(*_args, **_kwargs):
        raise redis.RedisError("redis unavailable")

    @staticmethod
    async def set(*_args, **_kwargs):
        raise redis.RedisError("redis unavailable")


def test_get_public_printer_info_success(client: TestClient, printer: Printer):
    response = client.get(f"/api/v1/public/printer/{printer.qr_token}")

    assert response.status_code == HTTPStatus.OK
    data = response.json()
    assert set(data.keys()) == EXPECTED_PUBLIC_FIELDS
    assert FORBIDDEN_PUBLIC_FIELDS.isdisjoint(data.keys())
    assert data["name"] == printer.name
    assert data["brand"] == printer.brand
    assert data["model"] == printer.model


def test_get_public_printer_info_not_found(client: TestClient):
    response = client.get("/api/v1/public/printer/non-existent-qr-token")

    assert response.status_code == HTTPStatus.NOT_FOUND
    assert response.json() == {"detail": "Printer not found"}


@pytest.mark.asyncio
async def test_create_public_printer_request_recarga_with_notes(
    client: TestClient,
    session: AsyncSession,
    printer: Printer,
):
    payload = {
        "request_type": "recarga",
        "requester_name": "  Maria Silva  ",
        "notes": "  Toner fraco  ",
    }

    response = client.post(f"/api/v1/public/printer/{printer.qr_token}/request", json=payload)

    assert response.status_code == HTTPStatus.CREATED
    data = response.json()
    assert set(data.keys()) == {"alert_type", "printer_name", "requester_name", "date", "message"}
    assert data["alert_type"] == "solicitacao_recarga"
    assert data["printer_name"] == printer.name
    assert data["requester_name"] == "Maria Silva"
    assert data["message"] == "Solicitação de recarga via QR Code por Maria Silva: Toner fraco"

    alerts = (await session.scalars(select(AlertHistory).where(AlertHistory.printer_id == printer.id))).all()
    assert len(alerts) == 1
    assert alerts[0].alert_type == "solicitacao_recarga"
    assert alerts[0].description == data["message"]


@pytest.mark.asyncio
@pytest.mark.parametrize("notes", [None, "", "   "])
async def test_create_public_printer_request_manutencao_without_notes(
    client: TestClient,
    session: AsyncSession,
    printer: Printer,
    notes: str | None,
):
    payload: dict[str, str] = {
        "request_type": "manutencao",
        "requester_name": "Joao Souza",
    }
    if notes is not None:
        payload["notes"] = notes

    response = client.post(f"/api/v1/public/printer/{printer.qr_token}/request", json=payload)

    assert response.status_code == HTTPStatus.CREATED
    data = response.json()
    assert data["alert_type"] == "solicitacao_manutencao"
    assert data["message"] == "Solicitação de manutenção via QR Code por Joao Souza"

    alerts = (await session.scalars(select(AlertHistory).where(AlertHistory.printer_id == printer.id))).all()
    assert len(alerts) == 1
    assert alerts[0].alert_type == "solicitacao_manutencao"


def test_create_public_printer_request_rate_limit_same_and_other_type(
    client: TestClient,
    printer: Printer,
):
    base_url = f"/api/v1/public/printer/{printer.qr_token}/request"

    first = client.post(base_url, json={"request_type": "recarga", "requester_name": "Ana Lima"})
    second = client.post(base_url, json={"request_type": "recarga", "requester_name": "Ana Lima"})
    other = client.post(base_url, json={"request_type": "manutencao", "requester_name": "Ana Lima"})

    assert first.status_code == HTTPStatus.CREATED
    assert second.status_code == HTTPStatus.TOO_MANY_REQUESTS
    assert other.status_code == HTTPStatus.CREATED


@pytest.mark.asyncio
async def test_create_public_printer_request_redis_unavailable_fail_open(
    client: TestClient,
    session: AsyncSession,
    printer: Printer,
):
    previous_override = app.dependency_overrides.get(get_redis_client)
    app.dependency_overrides[get_redis_client] = _BrokenRedis
    try:
        response = client.post(
            f"/api/v1/public/printer/{printer.qr_token}/request",
            json={"request_type": "recarga", "requester_name": "Carlos Dias"},
        )
    finally:
        if previous_override is None:
            app.dependency_overrides.pop(get_redis_client, None)
        else:
            app.dependency_overrides[get_redis_client] = previous_override

    assert response.status_code == HTTPStatus.CREATED
    alerts = (await session.scalars(select(AlertHistory).where(AlertHistory.printer_id == printer.id))).all()
    assert len(alerts) == 1


def test_create_public_printer_request_not_found(client: TestClient):
    response = client.post(
        "/api/v1/public/printer/non-existent-qr-token/request",
        json={"request_type": "recarga", "requester_name": "Maria Silva"},
    )

    assert response.status_code == HTTPStatus.NOT_FOUND
    assert response.json() == {"detail": "Printer not found"}


@pytest.mark.parametrize(
    "payload",
    [
        {"request_type": "invalido", "requester_name": "Maria Silva"},
        {"request_type": "recarga"},
        {"request_type": "recarga", "requester_name": ""},
        {"request_type": "recarga", "requester_name": "   "},
        {"request_type": "recarga", "requester_name": "A"},
        {"request_type": "recarga", "requester_name": "A" * (MAX_REQUESTER_NAME_LEN + 1)},
        {"request_type": "recarga", "requester_name": "Maria Silva", "notes": "N" * (MAX_NOTES_LEN + 1)},
    ],
)
def test_create_public_printer_request_validation_errors(
    client: TestClient,
    printer: Printer,
    payload: dict[str, str],
):
    response = client.post(f"/api/v1/public/printer/{printer.qr_token}/request", json=payload)

    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
