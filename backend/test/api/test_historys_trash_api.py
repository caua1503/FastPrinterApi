from datetime import date, timedelta
from http import HTTPStatus

import pytest
from sqlalchemy import select

from app.models.history_model import PrinterTrashHistory
from app.models.maintenance_model import PrinterMaintenanceInfo
from app.models.printer_model import Printer


@pytest.mark.asyncio
async def test_get_history_trash_guest(client, guest_token):
    response = client.get("/api/v1/history/trash", headers={"Authorization": f"Bearer {guest_token}"})
    assert response.status_code == HTTPStatus.FORBIDDEN


@pytest.mark.asyncio
async def test_get_history_trash_empty(client, member_token):
    response = client.get("/api/v1/history/trash", headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.OK
    assert response.json() == {"historys": [], "total": 0, "count": 0}


@pytest.mark.asyncio
async def test_get_history_trash(client, printer_trash_history: PrinterTrashHistory, member_token):
    response = client.get("/api/v1/history/trash", headers={"Authorization": f"Bearer {member_token}"})
    response_json = response.json()
    assert response.status_code == HTTPStatus.OK
    assert response_json["total"] == 1
    assert response_json["count"] == 1
    assert response_json["historys"][0]["id"] == printer_trash_history.id
    assert response_json["historys"][0]["printer_id"] == printer_trash_history.printer_id
    assert response_json["historys"][0]["date"] == printer_trash_history.date.strftime("%Y-%m-%d")
    assert response_json["historys"][0]["description"] == printer_trash_history.description


@pytest.mark.asyncio
async def test_create_history_trash(client, printer: Printer, member_token):
    response = client.post(
        "/api/v1/history/trash",
        json={
            "printer_id": printer.id,
            "date": date.today().strftime("%Y-%m-%d"),
            "description": "Test description",
        },
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert response.status_code == HTTPStatus.CREATED
    response_json = response.json()
    assert response_json["printer_id"] == printer.id
    assert response_json["description"] == "Test description"
    assert "id" in response_json


@pytest.mark.asyncio
async def test_update_history_trash(client, printer_trash_history: PrinterTrashHistory, member_token):
    new_description = "Updated description"
    response = client.put(
        f"/api/v1/history/trash/{printer_trash_history.id}",
        json={
            "printer_id": printer_trash_history.printer_id,
            "date": date.today().strftime("%Y-%m-%d"),
            "description": new_description,
        },
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert response.status_code == HTTPStatus.OK
    response_json = response.json()
    assert response_json["id"] == printer_trash_history.id
    assert response_json["description"] == new_description


@pytest.mark.asyncio
async def test_get_history_trash_by_printer_id(
    client, printer_trash_history: PrinterTrashHistory, printer: Printer, member_token
):
    response = client.get(
        f"/api/v1/history/trash?printer_id={printer.id}", headers={"Authorization": f"Bearer {member_token}"}
    )
    response_json = response.json()
    assert response.status_code == HTTPStatus.OK
    assert response_json["total"] == 1
    assert response_json["count"] == 1
    assert len(response_json["historys"]) > 0
    assert response_json["historys"][0]["printer_id"] == printer.id
    assert response_json["historys"][0]["id"] == printer_trash_history.id


@pytest.mark.asyncio
async def test_delete_history_trash(client, printer_trash_history: PrinterTrashHistory, member_token):
    response = client.delete(
        f"/api/v1/history/trash/{printer_trash_history.id}", headers={"Authorization": f"Bearer {member_token}"}
    )
    assert response.status_code == HTTPStatus.NO_CONTENT


@pytest.mark.asyncio
async def test_delete_history_trash_not_found(client, member_token):
    response = client.delete("/api/v1/history/trash/99999", headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.NOT_FOUND


@pytest.mark.asyncio
async def test_create_history_trash_printer_not_found(client, member_token):
    response = client.post(
        "/api/v1/history/trash",
        json={
            "printer_id": 99999,
            "date": date.today().isoformat(),
            "description": None,
        },
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert response.status_code == HTTPStatus.NOT_FOUND


@pytest.mark.asyncio
async def test_trash_updates_maintenance_info(client, session, printer: Printer, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    d1 = date.today() - timedelta(days=20)
    d2 = date.today() - timedelta(days=5)

    r1 = client.post(
        "/api/v1/history/trash",
        json={"printer_id": printer.id, "date": d1.isoformat(), "description": "First"},
        headers=headers,
    )
    assert r1.status_code == HTTPStatus.CREATED
    id1 = r1.json()["id"]

    r2 = client.post(
        "/api/v1/history/trash",
        json={"printer_id": printer.id, "date": d2.isoformat(), "description": "Second"},
        headers=headers,
    )
    assert r2.status_code == HTTPStatus.CREATED
    id2 = r2.json()["id"]

    info = await session.scalar(select(PrinterMaintenanceInfo).where(PrinterMaintenanceInfo.printer_id == printer.id))
    assert info is not None
    assert info.next_cleaning is not None

    # Update & delete leave PrinterMaintenanceInfo consistent with 0 records
    updated_trash = client.put(
        f"/api/v1/history/trash/{id2}",
        json={
            "printer_id": printer.id,
            "date": (date.today() - timedelta(days=1)).isoformat(),
            "description": "Upd",
        },
        headers=headers,
    )
    assert updated_trash.status_code == HTTPStatus.OK
    assert client.delete(f"/api/v1/history/trash/{id1}", headers=headers).status_code == HTTPStatus.NO_CONTENT
    assert client.delete(f"/api/v1/history/trash/{id2}", headers=headers).status_code == HTTPStatus.NO_CONTENT

    await session.refresh(info)
    assert info.next_cleaning is None
    assert info.cleaning_percentage == 0.0
