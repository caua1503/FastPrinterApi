from datetime import date, timedelta
from http import HTTPStatus

import pytest
from sqlalchemy import select

from app.models.history_model import AlertHistory, PrinterTrashHistory, RefillHistory
from app.models.maintenance_model import PrinterMaintenanceInfo
from app.models.printer_model import Printer
from app.services.maintenance_service import get_all_printers_maintenance_info

EXPECTED_ZERO_PCT = 0.0
EXPECTED_FULL_TRASH_PCT = 100.0
EXPECTED_HALF_PCT = 50.0


@pytest.mark.asyncio
async def test_get_printer_maintenance_info_admin(client, printer: Printer, admin_token):
    response = client.get(
        f"/api/v1/core/current/info/printer/{printer.id}",
        params={"limit": 10, "offset": 0},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert response.status_code == HTTPStatus.OK
    data = response.json()
    assert data == {
        "id": printer.id,
        "next_recharge": None,
        "percentage": EXPECTED_ZERO_PCT,
        "trash_cleaning_next_time": None,
        "trash_cleaning_percentage": EXPECTED_ZERO_PCT,
    }


@pytest.mark.asyncio
async def test_get_printer_maintenance_info_service(client, printer: Printer, member_token):
    response = client.get(
        f"/api/v1/core/info/printer/{printer.id}",
        params={"limit": 10, "offset": 0},
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert response.status_code == HTTPStatus.OK
    data = response.json()
    assert data == {
        "id": printer.id,
        "next_recharge": None,
        "percentage": EXPECTED_ZERO_PCT,
        "trash_cleaning_next_time": None,
        "trash_cleaning_percentage": EXPECTED_ZERO_PCT,
    }


@pytest.mark.asyncio
async def test_get_printer_maintenance_info_with_sufficient_history(
    client, session, printer: Printer, admin_token, member_token
):
    today = date.today()
    session.add_all([
        RefillHistory(
            printer_id=printer.id,
            date=today - timedelta(days=20),
            event_type="Refill",
            supply_id=printer.supply_id,
            description="Refill 1",
        ),
        RefillHistory(
            printer_id=printer.id,
            date=today - timedelta(days=10),
            event_type="Refill",
            supply_id=printer.supply_id,
            description="Refill 2",
        ),
        PrinterTrashHistory(
            printer_id=printer.id,
            date=today - timedelta(days=20),
            description="Trash 1",
        ),
        PrinterTrashHistory(
            printer_id=printer.id,
            date=today - timedelta(days=10),
            description="Trash 2",
        ),
    ])
    await session.commit()

    expected_next_date = today.isoformat()
    for path, token in (
        (f"/api/v1/core/current/info/printer/{printer.id}", admin_token),
        (f"/api/v1/core/info/printer/{printer.id}", member_token),
    ):
        response = client.get(
            path,
            params={"limit": 10, "offset": 0},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert response.status_code == HTTPStatus.OK
        data = response.json()
        assert data["id"] == printer.id
        assert data["next_recharge"] == expected_next_date
        assert date.fromisoformat(data["next_recharge"]) == today
        assert isinstance(data["percentage"], float)
        assert data["percentage"] == EXPECTED_ZERO_PCT
        assert data["trash_cleaning_next_time"] == expected_next_date
        assert date.fromisoformat(data["trash_cleaning_next_time"]) == today
        assert isinstance(data["trash_cleaning_percentage"], float)
        assert data["trash_cleaning_percentage"] == EXPECTED_FULL_TRASH_PCT


@pytest.mark.asyncio
async def test_get_all_printers_maintenance_info_deduplicates_alert(session, printer: Printer):
    today = date.today()
    session.add_all([
        PrinterTrashHistory(
            printer_id=printer.id,
            date=today - timedelta(days=20),
            description="Trash 1",
        ),
        PrinterTrashHistory(
            printer_id=printer.id,
            date=today - timedelta(days=10),
            description="Trash 2",
        ),
    ])
    await session.commit()

    first = await get_all_printers_maintenance_info(session)
    second = await get_all_printers_maintenance_info(session)

    assert first.updated == 1
    assert second.updated == 1

    alerts = (
        await session.scalars(
            select(AlertHistory).where(
                AlertHistory.printer_id == printer.id,
                AlertHistory.alert_type == "limpeza_urgente",
            )
        )
    ).all()
    assert len(alerts) == 1


@pytest.mark.asyncio
async def test_get_printer_maintenance_info_not_found(client, member_token):
    response = client.get(
        "/api/v1/core/info/printer/99999",
        params={"limit": 10, "offset": 0},
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert response.status_code == HTTPStatus.NOT_FOUND


@pytest.mark.asyncio
async def test_get_all_printer_maintenance_info_empty(client, member_token):
    response = client.get(
        "/api/v1/core/info/printer",
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert response.status_code == HTTPStatus.OK
    data = response.json()
    assert data == {"total": 0, "count": 0, "list": []}


@pytest.mark.asyncio
async def test_get_all_printer_maintenance_info_two_printers(client, session, printer: Printer, member_token):
    printer2 = Printer(
        name="Printer 2",
        description="Printer 2 description",
        status_id=printer.status_id,
        supply_id=printer.supply_id,
        department_id=printer.department_id,
        brand="Brand 2",
        model="Model 2",
        ip="192.168.1.20",
        forecast=date.today(),
        last_refill=date.today(),
        last_maintenance=date.today(),
        last_check=date.today(),
    )
    session.add(printer2)
    await session.commit()
    await session.refresh(printer2)

    info1 = PrinterMaintenanceInfo(
        printer_id=printer.id,
        last_update=date.today(),
        next_refill=date.today(),
        next_cleaning=date.today(),
        refill_percentage=80.0,
        cleaning_percentage=20.0,
    )
    info2 = PrinterMaintenanceInfo(
        printer_id=printer2.id,
        last_update=date.today(),
        next_refill=date.today(),
        next_cleaning=date.today(),
        refill_percentage=90.0,
        cleaning_percentage=10.0,
    )
    session.add_all([info1, info2])
    await session.commit()

    response = client.get(
        "/api/v1/core/info/printer",
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert response.status_code == HTTPStatus.OK
    data = response.json()
    expected_total = 2
    assert data["total"] == expected_total
    assert data["count"] == expected_total
    assert len(data["list"]) == expected_total

    item1 = data["list"][0]
    assert item1["department_id"] == {"id": printer.department.id, "name": printer.department.name}
    assert "printer_id" in item1
    assert "last_update" in item1
    assert "next_refill" in item1
    assert "next_cleaning" in item1
    assert "refill_percentage" in item1
    assert "cleaning_percentage" in item1


@pytest.mark.asyncio
async def test_get_all_printer_maintenance_info_pagination(client, session, printer: Printer, member_token):
    printer2 = Printer(
        name="Printer 2",
        description="Printer 2 description",
        status_id=printer.status_id,
        supply_id=printer.supply_id,
        department_id=printer.department_id,
        brand="Brand 2",
        model="Model 2",
        ip="192.168.1.20",
        forecast=date.today(),
        last_refill=date.today(),
        last_maintenance=date.today(),
        last_check=date.today(),
    )
    session.add(printer2)
    await session.commit()
    await session.refresh(printer2)

    info1 = PrinterMaintenanceInfo(
        printer_id=printer.id,
        last_update=date.today(),
        next_refill=date.today(),
        next_cleaning=date.today(),
        refill_percentage=80.0,
        cleaning_percentage=20.0,
    )
    info2 = PrinterMaintenanceInfo(
        printer_id=printer2.id,
        last_update=date.today(),
        next_refill=date.today(),
        next_cleaning=date.today(),
        refill_percentage=90.0,
        cleaning_percentage=10.0,
    )
    session.add_all([info1, info2])
    await session.commit()

    response = client.get(
        "/api/v1/core/info/printer",
        params={"limit": 1, "offset": 1},
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert response.status_code == HTTPStatus.OK
    data = response.json()
    expected_total = 2
    expected_count = 1
    assert data["total"] == expected_total
    assert data["count"] == expected_count
    assert len(data["list"]) == expected_count
