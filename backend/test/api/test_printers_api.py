from datetime import date, timedelta
from http import HTTPStatus

import pytest
import pytest_asyncio
import redis.asyncio as redis
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.config import get_config
from app.helpers.database_helper import get_redis_client
from app.main import app
from app.models import Printer, PrinterMaintenanceInfo, Status
from app.models.history_model import PrinterVisit, RefillHistory, StatusHistory
from app.services.printer_service import PRINTER_SUGGESTIONS_CACHE_KEY, PRINTER_SUGGESTIONS_CACHE_TTL_SECONDS

NONEXISTENT_ID = 99999
EXPECTED_DUAL_COUNT = 2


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
async def clear_printer_suggestions_cache(test_redis: redis.Redis):
    await test_redis.delete(PRINTER_SUGGESTIONS_CACHE_KEY)
    yield
    await test_redis.delete(PRINTER_SUGGESTIONS_CACHE_KEY)


@pytest.mark.asyncio
async def test_get_printers_guest(client, guest_token):
    response = client.get("/api/v1/printer/", headers={"Authorization": f"Bearer {guest_token}"})
    assert response.status_code == HTTPStatus.FORBIDDEN


@pytest.mark.asyncio
async def test_get_printers(client, member_token):
    response = client.get("/api/v1/printer/", headers={"Authorization": f"Bearer {member_token}"})
    response_json = response.json()
    assert response.status_code == HTTPStatus.OK
    assert response_json["total"] == 0
    assert response_json["count"] == 0
    assert response_json["printers"] == []


@pytest.mark.asyncio
async def test_get_printers_with_printers(client, printer: Printer, member_token):
    response = client.get("/api/v1/printer/", headers={"Authorization": f"Bearer {member_token}"})
    response_json = response.json()
    assert response.status_code == HTTPStatus.OK
    assert response_json["total"] == 1
    assert response_json["count"] == 1
    assert response_json["printers"][0]["id"] == printer.id
    assert response_json["printers"][0]["name"] == printer.name
    assert response_json["printers"][0]["brand"] == printer.brand
    assert response_json["printers"][0]["model"] == printer.model
    assert response_json["printers"][0]["ip"] == printer.ip
    assert response_json["printers"][0]["department_id"]["id"] == printer.department_id
    assert response_json["printers"][0]["supply_id"]["id"] == printer.supply_id
    assert response_json["printers"][0]["status_id"]["id"] == printer.status_id


@pytest.mark.asyncio
async def test_get_printer_by_id(client, printer: Printer, member_token):
    response = client.get(f"/api/v1/printer/{printer.id}", headers={"Authorization": f"Bearer {member_token}"})
    response_json = response.json()
    assert response.status_code == HTTPStatus.OK
    assert response_json["name"] == printer.name
    assert response_json["brand"] == printer.brand
    assert response_json["model"] == printer.model
    assert response_json["ip"] == printer.ip
    assert response_json["department_id"]["id"] == printer.department_id
    assert response_json["supply_id"]["id"] == printer.supply_id
    assert response_json["status_id"]["id"] == printer.status_id
    assert response_json["description"] == printer.description
    assert response_json["forecast"] == printer.forecast.strftime("%Y-%m-%d") if printer.forecast else None
    assert response_json["last_refill"] == printer.last_refill.strftime("%Y-%m-%d") if printer.last_refill else None
    assert (
        response_json["last_maintenance"] == printer.last_maintenance.strftime("%Y-%m-%d")
        if printer.last_maintenance
        else None
    )
    assert response_json["last_check"] == printer.last_check.strftime("%Y-%m-%d") if printer.last_check else None


@pytest.mark.asyncio
async def test_create_printer(client, status, supply, department, member_token):
    data = {
        "name": "Printer 1",
        "brand": "Brand 1",
        "model": "Model 1",
        "ip": "192.168.1.1",
        "department_id": department.id,
        "supply_id": supply.id,
        "status_id": status.id,
        "description": "Description 1",
        "forecast": "2025-01-01",
        "last_refill": "2025-01-01",
        "last_maintenance": "2025-01-01",
        "last_check": "2025-01-01",
    }
    response = client.post("/api/v1/printer/", json=data, headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.CREATED
    assert response.json()["name"] == data["name"]
    assert response.json()["brand"] == data["brand"]
    assert response.json()["model"] == data["model"]
    assert response.json()["ip"] == data["ip"]
    assert response.json()["department_id"] == data["department_id"]
    assert response.json()["supply_id"] == data["supply_id"]
    assert response.json()["status_id"] == data["status_id"]


@pytest.mark.asyncio
async def test_create_printer_with_ip_already_exists(client, printer: Printer, member_token):
    data = {
        "name": "Printer 1",
        "brand": "Brand 1",
        "model": "Model 1",
        "ip": printer.ip,
        "department_id": 1,
        "supply_id": 1,
        "status_id": 1,
        "description": "Description 1",
        "forecast": "2025-01-01",
        "last_refill": "2025-01-01",
        "last_maintenance": "2025-01-01",
        "last_check": "2025-01-01",
    }
    response = client.post("/api/v1/printer/", json=data, headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.BAD_REQUEST


@pytest.mark.asyncio
async def test_update_printer(client, printer: Printer, status, supply, department, member_token):  # noqa: PLR0917, PLR0913
    data = {
        "name": "Printer 1",
        "brand": "Brand 1",
        "model": "Model 1",
        "ip": "192.168.1.1",
        "department_id": department.id,
        "supply_id": supply.id,
        "status_id": status.id,
        "description": "Description 1",
        "forecast": "2025-01-02",
        "last_refill": "2025-01-02",
        "last_maintenance": "2025-01-02",
        "last_check": "2025-01-02",
    }
    response = client.put(
        f"/api/v1/printer/{printer.id}", json=data, headers={"Authorization": f"Bearer {member_token}"}
    )
    assert response.status_code == HTTPStatus.OK
    assert response.json()["forecast"] == "2025-01-02"
    assert response.json()["last_refill"] == "2025-01-02"
    assert response.json()["last_maintenance"] == "2025-01-02"
    assert response.json()["last_check"] == "2025-01-02"


@pytest.mark.asyncio
async def test_update_printer_with_ip_already_exists(client, printer: Printer, printer2: Printer, member_token):
    data = {
        "name": "Printer 1",
        "brand": "Brand 1",
        "model": "Model 1",
        "ip": printer.ip,
        "department_id": printer.department_id,
        "supply_id": printer.supply_id,
        "status_id": printer.status_id,
        "description": "Description 1",
        "forecast": "2025-01-01",
        "last_refill": "2025-01-01",
        "last_maintenance": "2025-01-01",
        "last_check": "2025-01-01",
    }
    response = client.put(
        f"/api/v1/printer/{printer2.id}", json=data, headers={"Authorization": f"Bearer {member_token}"}
    )
    assert response.status_code == HTTPStatus.BAD_REQUEST


@pytest.mark.asyncio
async def test_delete_printer(client, member_token):
    response = client.delete("/api/v1/printer/1", headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.NOT_FOUND


@pytest.mark.asyncio
async def test_delete_printer_with_printer_error(client, printer: Printer, member_token):
    response = client.delete(f"/api/v1/printer/{printer.id}", headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.NO_CONTENT


@pytest.mark.asyncio
async def test_get_printers_by_department_id(client, printer: Printer, member_token):
    response = client.get(
        f"/api/v1/printer/?department_id={printer.department_id}", headers={"Authorization": f"Bearer {member_token}"}
    )
    response_json = response.json()
    print(response_json)
    assert response.status_code == HTTPStatus.OK
    assert response_json["total"] == 1
    assert response_json["count"] == 1
    assert response_json["printers"][0]["id"] == printer.id
    assert response_json["printers"][0]["name"] == printer.name
    assert response_json["printers"][0]["brand"] == printer.brand
    assert response_json["printers"][0]["model"] == printer.model
    assert response_json["printers"][0]["ip"] == printer.ip
    assert response_json["printers"][0]["department_id"]["id"] == printer.department_id
    assert response_json["printers"][0]["supply_id"]["id"] == printer.supply_id
    assert response_json["printers"][0]["status_id"]["id"] == printer.status_id


@pytest.mark.asyncio
async def test_get_printers_by_supply_id(client, printer: Printer, member_token):
    response = client.get(
        f"/api/v1/printer/?supply_id={printer.supply_id}", headers={"Authorization": f"Bearer {member_token}"}
    )
    response_json = response.json()
    print(response_json)
    assert response.status_code == HTTPStatus.OK
    assert response_json["total"] == 1
    assert response_json["count"] == 1
    assert response_json["printers"][0]["id"] == printer.id
    assert response_json["printers"][0]["name"] == printer.name
    assert response_json["printers"][0]["brand"] == printer.brand
    assert response_json["printers"][0]["model"] == printer.model
    assert response_json["printers"][0]["ip"] == printer.ip
    assert response_json["printers"][0]["supply_id"]["id"] == printer.supply_id


@pytest.mark.asyncio
async def test_get_printers_by_status_id(client, printer: Printer, member_token):
    response = client.get(
        f"/api/v1/printer/?status_id={printer.status_id}", headers={"Authorization": f"Bearer {member_token}"}
    )
    response_json = response.json()
    print(response_json)
    assert response.status_code == HTTPStatus.OK
    assert response_json["total"] == 1
    assert response_json["count"] == 1
    assert response_json["printers"][0]["id"] == printer.id
    assert response_json["printers"][0]["name"] == printer.name
    assert response_json["printers"][0]["brand"] == printer.brand
    assert response_json["printers"][0]["model"] == printer.model
    assert response_json["printers"][0]["ip"] == printer.ip
    assert response_json["printers"][0]["status_id"]["id"] == printer.status_id


@pytest.mark.asyncio
async def test_get_printers_by_multiple_filters(client, printer: Printer, member_token):
    url = (
        f"/api/v1/printer/?department_id={printer.department_id}"
        f"&supply_id={printer.supply_id}"
        f"&status_id={printer.status_id}"
    )
    response = client.get(url, headers={"Authorization": f"Bearer {member_token}"})
    response_json = response.json()
    assert response.status_code == HTTPStatus.OK
    assert response_json["total"] == 1
    assert response_json["count"] == 1
    assert len(response_json["printers"]) == 1
    printer_json = response_json["printers"][0]
    assert printer_json["id"] == printer.id
    assert printer_json["department_id"]["id"] == printer.department_id
    assert printer_json["supply_id"]["id"] == printer.supply_id
    assert printer_json["status_id"]["id"] == printer.status_id


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("fk_field", "expected_detail"),
    [
        ("department_id", "Department not found"),
        ("status_id", "Status not found"),
        ("supply_id", "Supply not found"),
    ],
)
async def test_create_printer_with_nonexistent_fk_returns_404(
    client, printer: Printer, member_token, fk_field, expected_detail
):
    data = {
        "name": "Printer FK",
        "brand": "Brand 1",
        "model": "Model 1",
        "ip": "192.168.1.99",
        "department_id": printer.department_id,
        "supply_id": printer.supply_id,
        "status_id": printer.status_id,
        "description": "Description 1",
    }
    data[fk_field] = NONEXISTENT_ID
    response = client.post("/api/v1/printer/", json=data, headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.NOT_FOUND
    assert response.json()["detail"] == expected_detail


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("fk_field", "expected_detail"),
    [
        ("department_id", "Department not found"),
        ("status_id", "Status not found"),
        ("supply_id", "Supply not found"),
    ],
)
async def test_update_printer_with_nonexistent_fk_returns_404(
    client, printer: Printer, member_token, fk_field, expected_detail
):
    response = client.put(
        f"/api/v1/printer/{printer.id}",
        json={fk_field: NONEXISTENT_ID},
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert response.status_code == HTTPStatus.NOT_FOUND
    assert response.json()["detail"] == expected_detail


@pytest.mark.asyncio
async def test_delete_printer_with_linked_history_returns_409(client, session, printer: Printer, member_token):
    session.add(
        PrinterMaintenanceInfo(
            printer_id=printer.id,
            last_update=date.today(),
            next_refill=None,
            next_cleaning=None,
            refill_percentage=0.0,
            cleaning_percentage=0.0,
        )
    )
    await session.commit()

    response = client.delete(f"/api/v1/printer/{printer.id}", headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.CONFLICT
    assert response.json()["detail"] == "Printer has linked history records and cannot be deleted"


def _printer_payload(department_id: int, supply_id: int, status_id: int, **overrides) -> dict:
    payload = {
        "name": "Printer Test",
        "brand": "Brand 1",
        "model": "Model 1",
        "department_id": department_id,
        "supply_id": supply_id,
        "status_id": status_id,
    }
    payload.update(overrides)
    return payload


@pytest.mark.asyncio
@pytest.mark.parametrize("ip_override", [{}, {"ip": None}, {"ip": ""}, {"ip": "   "}])
async def test_create_network_printer_without_ip_returns_422(  # noqa: PLR0917, PLR0913
    client, status, supply, department, member_token, ip_override
):
    data = _printer_payload(department.id, supply.id, status.id, connection_type="network", **ip_override)
    response = client.post("/api/v1/printer/", json=data, headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    assert any("IP is required for network printers" in err["msg"] for err in response.json()["detail"])


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("overrides", "expected_ip", "expected_host_name"),
    [
        ({"host_name": "  PC-RECEP-01  "}, None, "PC-RECEP-01"),
        ({"ip": "  192.168.1.50  "}, "192.168.1.50", None),
        ({"ip": "192.168.1.51", "host_name": "PC-FIN-02"}, "192.168.1.51", "PC-FIN-02"),
    ],
)
async def test_create_shared_printer(  # noqa: PLR0917, PLR0913
    client, status, supply, department, member_token, overrides, expected_ip, expected_host_name
):
    data = _printer_payload(department.id, supply.id, status.id, connection_type="shared", **overrides)
    response = client.post("/api/v1/printer/", json=data, headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.CREATED
    response_json = response.json()
    assert response_json["connection_type"] == "shared"
    assert response_json["ip"] == expected_ip
    assert response_json["host_name"] == expected_host_name


@pytest.mark.asyncio
async def test_create_shared_printers_with_same_ip_returns_201(client, printer: Printer, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    for idx in ("A", "B"):
        data = _printer_payload(
            printer.department_id,
            printer.supply_id,
            printer.status_id,
            name=f"Shared {idx}",
            connection_type="shared",
            ip=printer.ip,
        )
        response = client.post("/api/v1/printer/", json=data, headers=headers)
        assert response.status_code == HTTPStatus.CREATED
        assert response.json()["connection_type"] == "shared"
        assert response.json()["ip"] == printer.ip


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "overrides",
    [{}, {"ip": "", "host_name": ""}, {"ip": "   ", "host_name": "   "}],
)
async def test_create_shared_printer_without_ip_or_host_name_returns_422(  # noqa: PLR0917, PLR0913
    client, status, supply, department, member_token, overrides
):
    data = _printer_payload(department.id, supply.id, status.id, connection_type="shared", **overrides)
    response = client.post("/api/v1/printer/", json=data, headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    assert any("IP or host_name is required for shared printers" in err["msg"] for err in response.json()["detail"])


@pytest.mark.asyncio
async def test_create_and_get_local_printers(client, status, supply, department, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    created_ids = []
    for idx in ("1", "2"):
        data = _printer_payload(
            department.id,
            supply.id,
            status.id,
            name=f"Local {idx}",
            connection_type="local",
        )
        response = client.post("/api/v1/printer/", json=data, headers=headers)
        assert response.status_code == HTTPStatus.CREATED
        response_json = response.json()
        assert response_json["connection_type"] == "local"
        assert response_json["ip"] is None
        assert response_json["host_name"] is None
        created_ids.append(response_json["id"])

    list_response = client.get("/api/v1/printer/", headers=headers)
    assert list_response.status_code == HTTPStatus.OK
    list_json = list_response.json()
    assert list_json["total"] == len(created_ids)
    assert list_json["count"] == len(created_ids)
    assert {item["id"] for item in list_json["printers"]} == set(created_ids)
    for item in list_json["printers"]:
        assert item["connection_type"] == "local"
        assert item["ip"] is None
        assert item["host_name"] is None

    detail_response = client.get(f"/api/v1/printer/{created_ids[0]}", headers=headers)
    assert detail_response.status_code == HTTPStatus.OK
    detail_json = detail_response.json()
    assert detail_json["connection_type"] == "local"
    assert detail_json["ip"] is None
    assert detail_json["host_name"] is None


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("create_overrides", "clear_ip"),
    [
        ({"connection_type": "local", "ip": "192.168.1.60"}, None),
        ({"connection_type": "local", "ip": "192.168.1.61"}, ""),
        ({"connection_type": "local", "ip": "192.168.1.64"}, "   "),
        ({"connection_type": "shared", "ip": "192.168.1.62", "host_name": "PC-SHARED-1"}, None),
        ({"connection_type": "shared", "ip": "192.168.1.63", "host_name": "PC-SHARED-2"}, ""),
    ],
)
async def test_update_printer_clears_ip(  # noqa: PLR0917, PLR0913
    client, status, supply, department, member_token, create_overrides, clear_ip
):
    headers = {"Authorization": f"Bearer {member_token}"}
    data = _printer_payload(department.id, supply.id, status.id, **create_overrides)
    created = client.post("/api/v1/printer/", json=data, headers=headers)
    assert created.status_code == HTTPStatus.CREATED

    response = client.put(
        f"/api/v1/printer/{created.json()['id']}",
        json={"ip": clear_ip},
        headers=headers,
    )
    assert response.status_code == HTTPStatus.OK
    response_json = response.json()
    assert response_json["ip"] is None
    assert response_json["connection_type"] == create_overrides["connection_type"]
    assert response_json["host_name"] == create_overrides.get("host_name")


@pytest.mark.asyncio
async def test_update_local_printer_to_network_without_ip_returns_422(client, status, supply, department, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    data = _printer_payload(department.id, supply.id, status.id, connection_type="local")
    created = client.post("/api/v1/printer/", json=data, headers=headers)
    assert created.status_code == HTTPStatus.CREATED

    response = client.put(
        f"/api/v1/printer/{created.json()['id']}",
        json={"connection_type": "network"},
        headers=headers,
    )
    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    assert response.json()["detail"] == "IP is required for network printers"


@pytest.mark.asyncio
async def test_update_shared_printer_to_network_with_conflicting_ip_returns_400(client, printer: Printer, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    data = _printer_payload(
        printer.department_id,
        printer.supply_id,
        printer.status_id,
        name="Shared Conflict",
        connection_type="shared",
        ip=printer.ip,
    )
    created = client.post("/api/v1/printer/", json=data, headers=headers)
    assert created.status_code == HTTPStatus.CREATED

    response = client.put(
        f"/api/v1/printer/{created.json()['id']}",
        json={"connection_type": "network"},
        headers=headers,
    )
    assert response.status_code == HTTPStatus.BAD_REQUEST
    assert response.json()["detail"] == "The IP is already in use"


@pytest.mark.asyncio
async def test_update_shared_printer_clears_host_name_when_ip_present(client, status, supply, department, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    data = _printer_payload(
        department.id,
        supply.id,
        status.id,
        connection_type="shared",
        ip="192.168.1.70",
        host_name="PC-70",
    )
    created = client.post("/api/v1/printer/", json=data, headers=headers)
    assert created.status_code == HTTPStatus.CREATED

    response = client.put(
        f"/api/v1/printer/{created.json()['id']}",
        json={"host_name": "   "},
        headers=headers,
    )
    assert response.status_code == HTTPStatus.OK
    response_json = response.json()
    assert response_json["host_name"] is None
    assert response_json["ip"] == "192.168.1.70"
    assert response_json["connection_type"] == "shared"


@pytest.mark.asyncio
async def test_update_shared_printer_clears_only_ip_returns_422(client, status, supply, department, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    data = _printer_payload(
        department.id,
        supply.id,
        status.id,
        connection_type="shared",
        ip="192.168.1.71",
    )
    created = client.post("/api/v1/printer/", json=data, headers=headers)
    assert created.status_code == HTTPStatus.CREATED

    response = client.put(
        f"/api/v1/printer/{created.json()['id']}",
        json={"ip": ""},
        headers=headers,
    )
    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    assert response.json()["detail"] == "IP or host_name is required for shared printers"


@pytest.mark.asyncio
async def test_update_printer_allowed_mode_transitions_and_strip(client, printer: Printer, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    shared = client.post(
        "/api/v1/printer/",
        json=_printer_payload(
            printer.department_id,
            printer.supply_id,
            printer.status_id,
            name="Shared Free",
            connection_type="shared",
            ip="192.168.1.80",
        ),
        headers=headers,
    )
    assert shared.status_code == HTTPStatus.CREATED
    shared_id = shared.json()["id"]

    to_network = client.put(
        f"/api/v1/printer/{shared_id}",
        json={"connection_type": "network", "host_name": "  PC-80  "},
        headers=headers,
    )
    assert to_network.status_code == HTTPStatus.OK
    assert to_network.json()["connection_type"] == "network"
    assert to_network.json()["ip"] == "192.168.1.80"
    assert to_network.json()["host_name"] == "PC-80"

    to_shared_dup_ip = client.put(
        f"/api/v1/printer/{shared_id}",
        json={"connection_type": "shared", "ip": f"  {printer.ip}  "},
        headers=headers,
    )
    assert to_shared_dup_ip.status_code == HTTPStatus.OK
    assert to_shared_dup_ip.json()["connection_type"] == "shared"
    assert to_shared_dup_ip.json()["ip"] == printer.ip

    keep_shared = client.put(
        f"/api/v1/printer/{shared_id}",
        json={"name": "Shared Updated"},
        headers=headers,
    )
    assert keep_shared.status_code == HTTPStatus.OK
    assert keep_shared.json()["connection_type"] == "shared"
    assert keep_shared.json()["ip"] == printer.ip


@pytest.mark.asyncio
async def test_printer_db_constraints_enforce_connection_type_and_network_ip(session, printer: Printer):
    status_id = printer.status_id
    supply_id = printer.supply_id
    department_id = printer.department_id
    existing_ip = printer.ip

    invalid_type = Printer(
        name="Invalid Mode",
        brand="Brand 1",
        model="Model 1",
        status_id=status_id,
        supply_id=supply_id,
        department_id=department_id,
        connection_type="invalid",
        ip="192.168.1.90",
        description=None,
        forecast=None,
        last_refill=None,
        last_maintenance=None,
        last_check=None,
    )
    session.add(invalid_type)
    with pytest.raises(IntegrityError):
        await session.flush()
    await session.rollback()

    duplicate_network = Printer(
        name="Duplicate Network",
        brand="Brand 1",
        model="Model 1",
        status_id=status_id,
        supply_id=supply_id,
        department_id=department_id,
        connection_type="network",
        ip=existing_ip,
        description=None,
        forecast=None,
        last_refill=None,
        last_maintenance=None,
        last_check=None,
    )
    session.add(duplicate_network)
    with pytest.raises(IntegrityError):
        await session.flush()
    await session.rollback()


@pytest.mark.asyncio
async def test_get_printer_suggestions_requires_auth(client):
    response = client.get("/api/v1/printer/suggestions")
    assert response.status_code == HTTPStatus.UNAUTHORIZED


@pytest.mark.asyncio
async def test_get_printer_suggestions_guest_forbidden(client, guest_token):
    response = client.get("/api/v1/printer/suggestions", headers={"Authorization": f"Bearer {guest_token}"})
    assert response.status_code == HTTPStatus.FORBIDDEN


@pytest.mark.asyncio
async def test_get_printer_suggestions_empty_db(client, member_token):
    response = client.get("/api/v1/printer/suggestions", headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.OK
    assert response.json() == {"brands": [], "models": [], "names": []}


@pytest.mark.asyncio
async def test_get_printer_suggestions_populated_ordering(client, status, supply, department, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    printers_to_create = [
        {"name": "Gamma", "brand": "Epson", "model": "L3250"},
        {"name": "alpha", "brand": "Epson", "model": "L3250"},
        {"name": "beta", "brand": "Canon", "model": "G3110"},
        {"name": "Delta", "brand": "brother", "model": "HL-1212W"},
        {"name": "Echo", "brand": "Zebra", "model": "SharedModel"},
        {"name": "Foxtrot", "brand": "alphaBrand", "model": "SharedModel"},
    ]
    for item in printers_to_create:
        response = client.post(
            "/api/v1/printer/",
            json=_printer_payload(department.id, supply.id, status.id, connection_type="local", **item),
            headers=headers,
        )
        assert response.status_code == HTTPStatus.CREATED

    response = client.get("/api/v1/printer/suggestions", headers=headers)
    assert response.status_code == HTTPStatus.OK
    assert response.json() == {
        "brands": [
            {"value": "Epson", "count": EXPECTED_DUAL_COUNT},
            {"value": "alphaBrand", "count": 1},
            {"value": "brother", "count": 1},
            {"value": "Canon", "count": 1},
            {"value": "Zebra", "count": 1},
        ],
        "models": [
            {"value": "L3250", "brand": "Epson", "count": EXPECTED_DUAL_COUNT},
            {"value": "G3110", "brand": "Canon", "count": 1},
            {"value": "HL-1212W", "brand": "brother", "count": 1},
            {"value": "SharedModel", "brand": "alphaBrand", "count": 1},
            {"value": "SharedModel", "brand": "Zebra", "count": 1},
        ],
        "names": [
            {"value": "alpha", "brand": "Epson", "model": "L3250"},
            {"value": "beta", "brand": "Canon", "model": "G3110"},
            {"value": "Delta", "brand": "brother", "model": "HL-1212W"},
            {"value": "Echo", "brand": "Zebra", "model": "SharedModel"},
            {"value": "Foxtrot", "brand": "alphaBrand", "model": "SharedModel"},
            {"value": "Gamma", "brand": "Epson", "model": "L3250"},
        ],
    }


@pytest.mark.asyncio
async def test_printer_suggestions_redis_cache_hit_and_invalidation(  # noqa: PLR0917, PLR0913
    client, session, test_redis, status, supply, department, member_token
):
    headers = {"Authorization": f"Bearer {member_token}"}

    created = client.post(
        "/api/v1/printer/",
        json=_printer_payload(
            department.id,
            supply.id,
            status.id,
            name="Recepção 01",
            brand="Epson",
            model="L3250",
            connection_type="local",
        ),
        headers=headers,
    )
    assert created.status_code == HTTPStatus.CREATED
    printer_id = created.json()["id"]

    assert await test_redis.get(PRINTER_SUGGESTIONS_CACHE_KEY) is None

    first_response = client.get("/api/v1/printer/suggestions", headers=headers)
    assert first_response.status_code == HTTPStatus.OK
    expected_initial = {
        "brands": [{"value": "Epson", "count": 1}],
        "models": [{"value": "L3250", "brand": "Epson", "count": 1}],
        "names": [{"value": "Recepção 01", "brand": "Epson", "model": "L3250"}],
    }
    assert first_response.json() == expected_initial

    assert await test_redis.get(PRINTER_SUGGESTIONS_CACHE_KEY) is not None
    ttl = await test_redis.ttl(PRINTER_SUGGESTIONS_CACHE_KEY)
    assert 0 < ttl <= PRINTER_SUGGESTIONS_CACHE_TTL_SECONDS

    session.add(
        Printer(
            name="Direct DB Printer",
            brand="HiddenBrand",
            model="HiddenModel",
            status_id=status.id,
            supply_id=supply.id,
            department_id=department.id,
            connection_type="local",
            description=None,
            forecast=None,
            last_refill=None,
            last_maintenance=None,
            last_check=None,
        )
    )
    await session.commit()

    second_response = client.get("/api/v1/printer/suggestions", headers=headers)
    assert second_response.status_code == HTTPStatus.OK
    assert second_response.json() == expected_initial

    post_response = client.post(
        "/api/v1/printer/",
        json=_printer_payload(
            department.id, supply.id, status.id, name="Financeiro 01", brand="HP", model="M404", connection_type="local"
        ),
        headers=headers,
    )
    assert post_response.status_code == HTTPStatus.CREATED
    assert await test_redis.exists(PRINTER_SUGGESTIONS_CACHE_KEY) == 0

    repopulated = client.get("/api/v1/printer/suggestions", headers=headers)
    assert repopulated.status_code == HTTPStatus.OK
    assert await test_redis.exists(PRINTER_SUGGESTIONS_CACHE_KEY) == 1
    assert any(item["value"] == "HP" for item in repopulated.json()["brands"])

    put_response = client.put(
        f"/api/v1/printer/{printer_id}",
        json={"name": "Recepção Atualizada"},
        headers=headers,
    )
    assert put_response.status_code == HTTPStatus.OK
    assert await test_redis.exists(PRINTER_SUGGESTIONS_CACHE_KEY) == 0

    after_put = client.get("/api/v1/printer/suggestions", headers=headers)
    assert after_put.status_code == HTTPStatus.OK
    assert await test_redis.exists(PRINTER_SUGGESTIONS_CACHE_KEY) == 1
    assert any(item["value"] == "Recepção Atualizada" for item in after_put.json()["names"])

    delete_response = client.delete(f"/api/v1/printer/{printer_id}", headers=headers)
    assert delete_response.status_code == HTTPStatus.NO_CONTENT
    assert await test_redis.exists(PRINTER_SUGGESTIONS_CACHE_KEY) == 0


@pytest.mark.asyncio
async def test_printer_suggestions_redis_fail_open(client, status, supply, department, member_token):
    class _BrokenRedis:
        @staticmethod
        async def get(*_args, **_kwargs):
            raise redis.RedisError("Redis unavailable")

        @staticmethod
        async def set(*_args, **_kwargs):
            raise redis.RedisError("Redis unavailable")

        @staticmethod
        async def delete(*_args, **_kwargs):
            raise redis.RedisError("Redis unavailable")

    headers = {"Authorization": f"Bearer {member_token}"}
    original_override = app.dependency_overrides.get(get_redis_client)
    app.dependency_overrides[get_redis_client] = _BrokenRedis
    try:
        created = client.post(
            "/api/v1/printer/",
            json=_printer_payload(
                department.id,
                supply.id,
                status.id,
                name="Fail Open",
                brand="Epson",
                model="L3250",
                connection_type="local",
            ),
            headers=headers,
        )
        assert created.status_code == HTTPStatus.CREATED
        printer_id = created.json()["id"]

        suggestions = client.get("/api/v1/printer/suggestions", headers=headers)
        assert suggestions.status_code == HTTPStatus.OK
        assert suggestions.json() == {
            "brands": [{"value": "Epson", "count": 1}],
            "models": [{"value": "L3250", "brand": "Epson", "count": 1}],
            "names": [{"value": "Fail Open", "brand": "Epson", "model": "L3250"}],
        }

        updated = client.put(
            f"/api/v1/printer/{printer_id}",
            json={"name": "Fail Open Updated"},
            headers=headers,
        )
        assert updated.status_code == HTTPStatus.OK

        deleted = client.delete(f"/api/v1/printer/{printer_id}", headers=headers)
        assert deleted.status_code == HTTPStatus.NO_CONTENT
    finally:
        if original_override is not None:
            app.dependency_overrides[get_redis_client] = original_override
        else:
            app.dependency_overrides.pop(get_redis_client, None)


@pytest.mark.asyncio
async def test_printer_canonical_normalization_post_and_put(client, status, supply, department, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}

    free_created = client.post(
        "/api/v1/printer/",
        json=_printer_payload(
            department.id,
            supply.id,
            status.id,
            name="Free Case",
            brand="Brother",
            model="DCP-L2540DW",
            connection_type="local",
        ),
        headers=headers,
    )
    assert free_created.status_code == HTTPStatus.CREATED
    assert free_created.json()["brand"] == "Brother"
    assert free_created.json()["model"] == "DCP-L2540DW"

    collapsed_created = client.post(
        "/api/v1/printer/",
        json=_printer_payload(
            department.id,
            supply.id,
            status.id,
            name="Collapsed Spaces",
            brand="  Epson   Pro  ",
            model="  EcoTank   L3250  ",
            connection_type="local",
        ),
        headers=headers,
    )
    assert collapsed_created.status_code == HTTPStatus.CREATED
    assert collapsed_created.json()["brand"] == "Epson Pro"
    assert collapsed_created.json()["model"] == "EcoTank L3250"

    canonical_base = client.post(
        "/api/v1/printer/",
        json=_printer_payload(
            department.id,
            supply.id,
            status.id,
            name="Epson Base",
            brand="Epson",
            model="L3250",
            connection_type="local",
        ),
        headers=headers,
    )
    assert canonical_base.status_code == HTTPStatus.CREATED

    reused_post = client.post(
        "/api/v1/printer/",
        json=_printer_payload(
            department.id,
            supply.id,
            status.id,
            name="Epson Lowercase",
            brand="  epson  ",
            model="  l3250  ",
            connection_type="local",
        ),
        headers=headers,
    )
    assert reused_post.status_code == HTTPStatus.CREATED
    assert reused_post.json()["brand"] == "Epson"
    assert reused_post.json()["model"] == "L3250"

    reused_put = client.put(
        f"/api/v1/printer/{free_created.json()['id']}",
        json={"brand": "  epson  ", "model": "l3250"},
        headers=headers,
    )
    assert reused_put.status_code == HTTPStatus.OK
    assert reused_put.json()["brand"] == "Epson"
    assert reused_put.json()["model"] == "L3250"

    collapsed_put = client.put(
        f"/api/v1/printer/{free_created.json()['id']}",
        json={"brand": "  Canon   Brazil  ", "model": "  MegaTank   G3110  "},
        headers=headers,
    )
    assert collapsed_put.status_code == HTTPStatus.OK
    assert collapsed_put.json()["brand"] == "Canon Brazil"
    assert collapsed_put.json()["model"] == "MegaTank G3110"


@pytest.mark.asyncio
@pytest.mark.parametrize("invalid_value", ["", "   ", "\t\n"])
@pytest.mark.parametrize("field", ["brand", "model"])
async def test_printer_blank_brand_or_model_returns_422_on_post_and_put(  # noqa: PLR0917, PLR0913
    client, status, supply, department, member_token, field, invalid_value
):
    headers = {"Authorization": f"Bearer {member_token}"}

    post_payload = _printer_payload(
        department.id,
        supply.id,
        status.id,
        name="Invalid Text",
        brand="Epson",
        model="L3250",
        connection_type="local",
    )
    post_payload[field] = invalid_value
    post_response = client.post("/api/v1/printer/", json=post_payload, headers=headers)
    assert post_response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY

    created = client.post(
        "/api/v1/printer/",
        json=_printer_payload(
            department.id,
            supply.id,
            status.id,
            name="Valid Printer",
            brand="Epson",
            model="L3250",
            connection_type="local",
        ),
        headers=headers,
    )
    assert created.status_code == HTTPStatus.CREATED

    put_response = client.put(
        f"/api/v1/printer/{created.json()['id']}",
        json={field: invalid_value},
        headers=headers,
    )
    assert put_response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY


@pytest.mark.asyncio
async def test_get_printers_case_insensitive_filters_and_pagination(client, status, supply, department, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    printers_data = [
        {
            "name": "Recepção 01",
            "brand": "Epson",
            "model": "L3250",
            "connection_type": "network",
            "ip": "10.0.0.15",
            "host_name": None,
        },
        {
            "name": "Almoxarifado Local",
            "brand": "Epson",
            "model": "L4260",
            "connection_type": "local",
        },
        {
            "name": "Financeiro Compartilhada",
            "brand": "Brother",
            "model": "DCP-L2540DW",
            "connection_type": "shared",
            "ip": None,
            "host_name": "PC-FINANCEIRO-09",
        },
    ]
    for item in printers_data:
        response = client.post(
            "/api/v1/printer/",
            json=_printer_payload(department.id, supply.id, status.id, **item),
            headers=headers,
        )
        assert response.status_code == HTTPStatus.CREATED

    by_brand = client.get("/api/v1/printer/?brand=ePsOn", headers=headers)
    assert by_brand.status_code == HTTPStatus.OK
    assert by_brand.json()["total"] == EXPECTED_DUAL_COUNT
    assert by_brand.json()["count"] == EXPECTED_DUAL_COUNT
    assert {item["name"] for item in by_brand.json()["printers"]} == {"Recepção 01", "Almoxarifado Local"}

    paginated = client.get("/api/v1/printer/?brand=epson&limit=1&offset=0", headers=headers)
    assert paginated.status_code == HTTPStatus.OK
    assert paginated.json()["total"] == EXPECTED_DUAL_COUNT
    assert paginated.json()["count"] == 1
    assert len(paginated.json()["printers"]) == 1

    paginated_page_2 = client.get("/api/v1/printer/?brand=epson&limit=1&offset=1", headers=headers)
    assert paginated_page_2.status_code == HTTPStatus.OK
    assert paginated_page_2.json()["total"] == EXPECTED_DUAL_COUNT
    assert paginated_page_2.json()["count"] == 1
    assert paginated_page_2.json()["printers"][0]["id"] != paginated.json()["printers"][0]["id"]

    by_model = client.get("/api/v1/printer/?model=l3250", headers=headers)
    assert by_model.status_code == HTTPStatus.OK
    assert by_model.json()["total"] == 1
    assert by_model.json()["count"] == 1
    assert by_model.json()["printers"][0]["name"] == "Recepção 01"

    by_ip = client.get("/api/v1/printer/?search=10.0.0.15", headers=headers)
    assert by_ip.status_code == HTTPStatus.OK
    assert by_ip.json()["total"] == 1
    assert by_ip.json()["count"] == 1
    assert by_ip.json()["printers"][0]["name"] == "Recepção 01"

    by_host_name = client.get("/api/v1/printer/?search=pc-financeiro", headers=headers)
    assert by_host_name.status_code == HTTPStatus.OK
    assert by_host_name.json()["total"] == 1
    assert by_host_name.json()["count"] == 1
    assert by_host_name.json()["printers"][0]["name"] == "Financeiro Compartilhada"

    by_local_name = client.get("/api/v1/printer/?search=almoxarifado", headers=headers)
    assert by_local_name.status_code == HTTPStatus.OK
    assert by_local_name.json()["total"] == 1
    assert by_local_name.json()["count"] == 1
    assert by_local_name.json()["printers"][0]["name"] == "Almoxarifado Local"


@pytest.mark.asyncio
async def test_get_printers_filters_escape_like_wildcards(client, status, supply, department, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    printers_data = [
        {"name": "100% Toner", "brand": "Brand_A", "model": "M_1"},
        {"name": "1000 Toner", "brand": "BrandXA", "model": "MX1"},
        {"name": "Regular", "brand": "Other", "model": "Z9"},
    ]
    for item in printers_data:
        response = client.post(
            "/api/v1/printer/",
            json=_printer_payload(department.id, supply.id, status.id, connection_type="local", **item),
            headers=headers,
        )
        assert response.status_code == HTTPStatus.CREATED

    percent_search = client.get("/api/v1/printer/", params={"search": "%"}, headers=headers)
    assert percent_search.status_code == HTTPStatus.OK
    assert percent_search.json()["total"] == 1
    assert percent_search.json()["count"] == 1
    assert percent_search.json()["printers"][0]["name"] == "100% Toner"

    underscore_brand = client.get("/api/v1/printer/", params={"brand": "Brand_A"}, headers=headers)
    assert underscore_brand.status_code == HTTPStatus.OK
    assert underscore_brand.json()["total"] == 1
    assert underscore_brand.json()["count"] == 1
    assert underscore_brand.json()["printers"][0]["brand"] == "Brand_A"

    underscore_model = client.get("/api/v1/printer/", params={"model": "M_1"}, headers=headers)
    assert underscore_model.status_code == HTTPStatus.OK
    assert underscore_model.json()["total"] == 1
    assert underscore_model.json()["count"] == 1
    assert underscore_model.json()["printers"][0]["model"] == "M_1"

    underscore_search = client.get("/api/v1/printer/", params={"search": "Brand_A"}, headers=headers)
    assert underscore_search.status_code == HTTPStatus.OK
    assert underscore_search.json()["total"] == 1
    assert underscore_search.json()["count"] == 1
    assert underscore_search.json()["printers"][0]["brand"] == "Brand_A"


@pytest.mark.asyncio
async def test_get_printers_and_detail_forecast_and_pending_visit(  # noqa: PLR0913, PLR0917
    client,
    session,
    status,
    supply,
    department,
    member_token,
):
    cfg = get_config()
    today = date.today()
    visit_next_date = today + timedelta(days=2)
    system_next_date = today + timedelta(days=5)
    manual_forecast_date = today + timedelta(days=7)
    ignored_date = today + timedelta(days=14)

    visit_printer = Printer(
        name="Visit Precedence Printer",
        description=None,
        status_id=status.id,
        supply_id=supply.id,
        department_id=department.id,
        brand="Brand",
        model="Model",
        connection_type="local",
        forecast=ignored_date,
        last_refill=None,
        last_maintenance=None,
        last_check=today,
    )
    system_printer = Printer(
        name="System Forecast Printer",
        description=None,
        status_id=status.id,
        supply_id=supply.id,
        department_id=department.id,
        brand="Brand",
        model="Model",
        connection_type="local",
        forecast=ignored_date,
        last_refill=None,
        last_maintenance=None,
        last_check=None,
    )
    manual_printer = Printer(
        name="Manual Fallback Printer",
        description=None,
        status_id=status.id,
        supply_id=supply.id,
        department_id=department.id,
        brand="Brand",
        model="Model",
        connection_type="local",
        forecast=manual_forecast_date,
        last_refill=None,
        last_maintenance=None,
        last_check=None,
    )
    session.add_all([visit_printer, system_printer, manual_printer])
    await session.flush()

    visit = PrinterVisit(
        printer_id=visit_printer.id,
        visit_date=today,
        supply_level="critical_running",
        planned_action="refill",
        next_action_date=visit_next_date,
        notes="Private visit note",
    )
    session.add(visit)
    session.add_all([
        PrinterMaintenanceInfo(
            printer_id=visit_printer.id,
            last_update=today,
            next_refill=ignored_date,
            next_cleaning=None,
            refill_percentage=0.0,
            cleaning_percentage=0.0,
        ),
        PrinterMaintenanceInfo(
            printer_id=system_printer.id,
            last_update=today,
            next_refill=system_next_date,
            next_cleaning=None,
            refill_percentage=0.0,
            cleaning_percentage=0.0,
        ),
        PrinterMaintenanceInfo(
            printer_id=manual_printer.id,
            last_update=today,
            next_refill=ignored_date,
            next_cleaning=None,
            refill_percentage=0.0,
            cleaning_percentage=0.0,
        ),
    ])
    session.add_all([
        RefillHistory(
            printer_id=system_printer.id,
            date=today - timedelta(days=idx + 1),
            event_type="Refill",
            supply_id=supply.id,
            description=f"System refill {idx}",
        )
        for idx in range(cfg.RELIABLE_REFILL_MIN_COUNT)
    ])
    session.add_all([
        RefillHistory(
            printer_id=manual_printer.id,
            date=today - timedelta(days=idx + 1),
            event_type="Refill",
            supply_id=supply.id,
            description=f"Manual refill {idx}",
        )
        for idx in range(cfg.RELIABLE_REFILL_MIN_COUNT - 1)
    ])
    await session.commit()

    headers = {"Authorization": f"Bearer {member_token}"}
    list_response = client.get("/api/v1/printer/", headers=headers)
    assert list_response.status_code == HTTPStatus.OK
    by_id = {item["id"]: item for item in list_response.json()["printers"]}

    expected_pending_visit = {
        "id": visit.id,
        "visit_date": today.isoformat(),
        "supply_level": "critical_running",
        "planned_action": "refill",
        "next_action_date": visit_next_date.isoformat(),
    }

    for printer_obj, expected_payload in (
        (
            visit_printer,
            {
                "pending_visit": expected_pending_visit,
                "effective_next_refill": visit_next_date.isoformat(),
                "forecast_source": "visit",
                "is_forecast_reliable": False,
            },
        ),
        (
            system_printer,
            {
                "pending_visit": None,
                "effective_next_refill": system_next_date.isoformat(),
                "forecast_source": "system",
                "is_forecast_reliable": True,
            },
        ),
        (
            manual_printer,
            {
                "pending_visit": None,
                "effective_next_refill": manual_forecast_date.isoformat(),
                "forecast_source": "manual",
                "is_forecast_reliable": False,
            },
        ),
    ):
        detail_response = client.get(f"/api/v1/printer/{printer_obj.id}", headers=headers)
        assert detail_response.status_code == HTTPStatus.OK
        for payload in (by_id[printer_obj.id], detail_response.json()):
            assert payload["pending_visit"] == expected_payload["pending_visit"]
            assert payload["effective_next_refill"] == expected_payload["effective_next_refill"]
            assert payload["forecast_source"] == expected_payload["forecast_source"]
            assert payload["is_forecast_reliable"] is expected_payload["is_forecast_reliable"]


@pytest.mark.asyncio
async def test_update_printer_records_status_history_only_on_change(client, session, printer: Printer, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    new_status = Status(status="Em manutenção", description="Status alternativo")
    session.add(new_status)
    await session.commit()
    await session.refresh(new_status)

    # Same status_id -> no StatusHistory created
    same_resp = client.put(
        f"/api/v1/printer/{printer.id}",
        json={"status_id": printer.status_id},
        headers=headers,
    )
    assert same_resp.status_code == HTTPStatus.OK
    history_same = (await session.scalars(select(StatusHistory).where(StatusHistory.printer_id == printer.id))).all()
    assert history_same == []

    # Omitted status_id -> no StatusHistory created
    omit_resp = client.put(
        f"/api/v1/printer/{printer.id}",
        json={"name": "Renamed Printer"},
        headers=headers,
    )
    assert omit_resp.status_code == HTTPStatus.OK
    history_omit = (await session.scalars(select(StatusHistory).where(StatusHistory.printer_id == printer.id))).all()
    assert history_omit == []

    # Changed status_id -> StatusHistory created automatically
    change_resp = client.put(
        f"/api/v1/printer/{printer.id}",
        json={"status_id": new_status.id},
        headers=headers,
    )
    assert change_resp.status_code == HTTPStatus.OK
    history_changed = (await session.scalars(select(StatusHistory).where(StatusHistory.printer_id == printer.id))).all()
    assert len(history_changed) == 1
    assert history_changed[0].printer_id == printer.id
    assert history_changed[0].status_id == new_status.id
    assert history_changed[0].date == date.today()


@pytest.mark.asyncio
async def test_printer_qr_token_returned_and_unique(client, status, supply, department, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    first_payload = {
        "name": "QR Printer 1",
        "brand": "Brand 1",
        "model": "Model 1",
        "ip": "192.168.10.1",
        "department_id": department.id,
        "supply_id": supply.id,
        "status_id": status.id,
    }
    second_payload = {
        "name": "QR Printer 2",
        "brand": "Brand 2",
        "model": "Model 2",
        "ip": "192.168.10.2",
        "department_id": department.id,
        "supply_id": supply.id,
        "status_id": status.id,
    }

    first_create = client.post("/api/v1/printer/", json=first_payload, headers=headers)
    second_create = client.post("/api/v1/printer/", json=second_payload, headers=headers)
    assert first_create.status_code == HTTPStatus.CREATED
    assert second_create.status_code == HTTPStatus.CREATED

    first_data = first_create.json()
    second_data = second_create.json()
    first_token = first_data["qr_token"]
    second_token = second_data["qr_token"]
    assert isinstance(first_token, str)
    assert first_token
    assert isinstance(second_token, str)
    assert second_token
    assert first_token != second_token

    list_response = client.get("/api/v1/printer/", headers=headers)
    assert list_response.status_code == HTTPStatus.OK
    listed_tokens = {item["id"]: item["qr_token"] for item in list_response.json()["printers"]}
    assert listed_tokens[first_data["id"]] == first_token
    assert listed_tokens[second_data["id"]] == second_token

    detail_response = client.get(f"/api/v1/printer/{first_data['id']}", headers=headers)
    assert detail_response.status_code == HTTPStatus.OK
    assert detail_response.json()["qr_token"] == first_token


@pytest.mark.asyncio
async def test_regenerate_printer_qr_token_auth_and_errors(client, printer: Printer, guest_token, member_token):
    unauth_response = client.post(f"/api/v1/printer/{printer.id}/qr-token/regenerate")
    assert unauth_response.status_code == HTTPStatus.UNAUTHORIZED

    guest_response = client.post(
        f"/api/v1/printer/{printer.id}/qr-token/regenerate",
        headers={"Authorization": f"Bearer {guest_token}"},
    )
    assert guest_response.status_code == HTTPStatus.FORBIDDEN

    not_found_response = client.post(
        f"/api/v1/printer/{NONEXISTENT_ID}/qr-token/regenerate",
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert not_found_response.status_code == HTTPStatus.NOT_FOUND


@pytest.mark.asyncio
async def test_regenerate_printer_qr_token_rotates_public_access(client, printer: Printer, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    old_token = printer.qr_token

    response = client.post(f"/api/v1/printer/{printer.id}/qr-token/regenerate", headers=headers)
    assert response.status_code == HTTPStatus.OK
    body = response.json()
    new_token = body["qr_token"]
    assert body["id"] == printer.id
    assert isinstance(new_token, str)
    assert new_token
    assert new_token != old_token

    old_public = client.get(f"/api/v1/public/printer/{old_token}")
    assert old_public.status_code == HTTPStatus.NOT_FOUND

    new_public = client.get(f"/api/v1/public/printer/{new_token}")
    assert new_public.status_code == HTTPStatus.OK


@pytest.mark.asyncio
async def test_get_printer_by_qr_token_auth_and_errors(client, printer: Printer, guest_token, member_token):
    unauth_response = client.get(f"/api/v1/printer/by-qr/{printer.qr_token}")
    assert unauth_response.status_code == HTTPStatus.UNAUTHORIZED

    guest_response = client.get(
        f"/api/v1/printer/by-qr/{printer.qr_token}",
        headers={"Authorization": f"Bearer {guest_token}"},
    )
    assert guest_response.status_code == HTTPStatus.FORBIDDEN

    not_found_response = client.get(
        "/api/v1/printer/by-qr/nonexistent-qr-token",
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert not_found_response.status_code == HTTPStatus.NOT_FOUND


@pytest.mark.asyncio
async def test_get_printer_by_qr_token_success(client, printer: Printer, member_token):
    response = client.get(
        f"/api/v1/printer/by-qr/{printer.qr_token}",
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert response.status_code == HTTPStatus.OK
    payload = response.json()
    expected_keys = {
        "id",
        "qr_token",
        "name",
        "brand",
        "model",
        "ip",
        "host_name",
        "supply_id",
        "status_id",
        "department_id",
        "pending_visit",
        "effective_next_refill",
        "forecast_source",
        "is_forecast_reliable",
        "last_refill",
        "last_maintenance",
        "last_check",
    }
    assert expected_keys.issubset(payload.keys())
    assert payload["id"] == printer.id
    assert payload["qr_token"] == printer.qr_token
    assert payload["name"] == printer.name
    assert payload["brand"] == printer.brand
    assert payload["model"] == printer.model
    assert payload["ip"] == printer.ip
