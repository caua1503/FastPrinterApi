from datetime import date, timedelta
from http import HTTPStatus

import pytest
from sqlalchemy import select

from app.models.history_model import RefillHistory
from app.models.maintenance_model import PrinterMaintenanceInfo
from app.models.printer_model import Printer
from app.models.supply_model import Supply


@pytest.mark.asyncio
async def test_get_history_recharge_guest(client, guest_token):
    response = client.get("/api/v1/history/recharge", headers={"Authorization": f"Bearer {guest_token}"})
    assert response.status_code == HTTPStatus.FORBIDDEN


@pytest.mark.asyncio
async def test_get_history_recharge_empty(client, member_token):
    response = client.get("/api/v1/history/recharge", headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.OK
    assert response.json() == {"historys": [], "total": 0, "count": 0}


@pytest.mark.asyncio
async def test_get_history_recharge(client, refill_history: RefillHistory, member_token):
    response = client.get("/api/v1/history/recharge", headers={"Authorization": f"Bearer {member_token}"})
    response_json = response.json()
    assert response.status_code == HTTPStatus.OK
    assert response_json["total"] == 1
    assert response_json["count"] == 1
    assert response_json["historys"][0]["id"] == refill_history.id
    assert response_json["historys"][0]["printer_id"] == refill_history.printer_id
    assert response_json["historys"][0]["date"] == refill_history.date.strftime("%Y-%m-%d")
    assert response_json["historys"][0]["event_type"] == refill_history.event_type
    assert response_json["historys"][0]["supply_id"] == refill_history.supply_id
    assert response_json["historys"][0]["description"] == refill_history.description


@pytest.mark.asyncio
async def test_get_history_recharge_by_id(client, refill_history: RefillHistory, member_token):
    response = client.get(
        f"/api/v1/history/recharge/{refill_history.id}", headers={"Authorization": f"Bearer {member_token}"}
    )
    response_json = response.json()
    assert response.status_code == HTTPStatus.OK
    assert response_json["id"] == refill_history.id
    assert response_json["printer_id"] == refill_history.printer_id
    assert response_json["date"] == refill_history.date.strftime("%Y-%m-%d")
    assert response_json["event_type"] == refill_history.event_type
    assert response_json["supply_id"] == refill_history.supply_id
    assert response_json["description"] == refill_history.description


@pytest.mark.asyncio
async def test_create_history_recharge(client, printer: Printer, supply: Supply, member_token):
    response = client.post(
        "/api/v1/history/recharge",
        json={
            "printer_id": printer.id,
            "date": date.today().strftime("%Y-%m-%d"),
            "event_type": "Test Recharge",
            "supply_id": supply.id,
            "description": "Test description",
        },
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert response.status_code == HTTPStatus.CREATED
    response_json = response.json()
    assert response_json["printer_id"] == printer.id
    assert response_json["supply_id"] == supply.id
    assert response_json["description"] == "Test description"
    assert "id" in response_json


@pytest.mark.asyncio
async def test_update_history_recharge(client, refill_history: RefillHistory, supply2: Supply, member_token):
    new_description = "Updated description"
    new_event_type = "Updated event type"
    response = client.put(
        f"/api/v1/history/recharge/{refill_history.id}",
        json={
            "printer_id": refill_history.printer_id,
            "date": date.today().strftime("%Y-%m-%d"),
            "event_type": new_event_type,
            "supply_id": supply2.id,
            "description": new_description,
        },
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert response.status_code == HTTPStatus.OK
    response_json = response.json()
    assert response_json["id"] == refill_history.id
    assert response_json["description"] == new_description
    assert response_json["event_type"] == new_event_type
    assert response_json["supply_id"] == supply2.id


@pytest.mark.asyncio
async def test_get_history_recharge_by_printer_id(
    client, refill_history: RefillHistory, printer: Printer, member_token
):
    response = client.get(
        f"/api/v1/history/recharge?printer_id={printer.id}", headers={"Authorization": f"Bearer {member_token}"}
    )
    response_json = response.json()
    assert response.status_code == HTTPStatus.OK
    assert response_json["total"] == 1
    assert response_json["count"] == 1
    assert len(response_json["historys"]) > 0
    assert response_json["historys"][0]["printer_id"] == printer.id
    assert response_json["historys"][0]["id"] == refill_history.id


@pytest.mark.asyncio
async def test_delete_history_recharge(client, refill_history: RefillHistory, member_token):
    response = client.delete(
        f"/api/v1/history/recharge/{refill_history.id}", headers={"Authorization": f"Bearer {member_token}"}
    )
    assert response.status_code == HTTPStatus.NO_CONTENT


@pytest.mark.asyncio
async def test_delete_history_recharge_not_found(client, member_token):
    response = client.delete("/api/v1/history/recharge/99999", headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.NOT_FOUND


@pytest.mark.asyncio
async def test_recharge_syncs_last_refill_and_maintenance_info(
    client, session, printer: Printer, supply: Supply, member_token
):
    headers = {"Authorization": f"Bearer {member_token}"}
    older_date = date.today() - timedelta(days=10)
    newer_date = date.today() - timedelta(days=2)

    resp_old = client.post(
        "/api/v1/history/recharge",
        json={
            "printer_id": printer.id,
            "date": older_date.isoformat(),
            "event_type": "Recarga",
            "supply_id": supply.id,
            "description": "Old",
        },
        headers=headers,
    )
    assert resp_old.status_code == HTTPStatus.CREATED
    old_id = resp_old.json()["id"]

    await session.refresh(printer)
    assert printer.last_refill == older_date
    info = await session.scalar(select(PrinterMaintenanceInfo).where(PrinterMaintenanceInfo.printer_id == printer.id))
    assert info is not None

    resp_new = client.post(
        "/api/v1/history/recharge",
        json={
            "printer_id": printer.id,
            "date": newer_date.isoformat(),
            "event_type": "Recarga",
            "supply_id": supply.id,
            "description": "New",
        },
        headers=headers,
    )
    assert resp_new.status_code == HTTPStatus.CREATED
    new_id = resp_new.json()["id"]

    await session.refresh(printer)
    assert printer.last_refill == newer_date

    # Moving newest record backwards recalculates last_refill to older_date
    even_older = date.today() - timedelta(days=20)
    resp_upd = client.put(
        f"/api/v1/history/recharge/{new_id}",
        json={
            "printer_id": printer.id,
            "date": even_older.isoformat(),
            "event_type": "Recarga",
            "supply_id": supply.id,
            "description": "Moved back",
        },
        headers=headers,
    )
    assert resp_upd.status_code == HTTPStatus.OK
    await session.refresh(printer)
    assert printer.last_refill == older_date

    # Deleting both resets last_refill to None and keeps PrinterMaintenanceInfo consistent
    assert client.delete(f"/api/v1/history/recharge/{old_id}", headers=headers).status_code == HTTPStatus.NO_CONTENT
    await session.refresh(printer)
    assert printer.last_refill == even_older

    assert client.delete(f"/api/v1/history/recharge/{new_id}", headers=headers).status_code == HTTPStatus.NO_CONTENT
    await session.refresh(printer)
    assert printer.last_refill is None
    info = await session.scalar(select(PrinterMaintenanceInfo).where(PrinterMaintenanceInfo.printer_id == printer.id))
    assert info is not None
    assert info.next_refill is None
    assert info.refill_percentage == 0.0
