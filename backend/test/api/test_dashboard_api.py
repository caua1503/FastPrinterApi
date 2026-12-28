from datetime import date, timedelta
from http import HTTPStatus

import pytest

from app.main import app
from app.models.history_model import AlertHistory, RefillHistory
from app.models.printer_model import Printer, Status
from app.models.supply_model import Supply, SupplyType
from app.schemas.dashboard_schema import DashboardSummarySchema
from app.services.dashboard_service import RECENT_ALERTS_LIMIT, RECENT_REFILLS_LIMIT


def test_dashboard_route_response_model():
    route_map = {
        (route.path, tuple(route.methods)): route.response_model
        for route in app.routes
        if hasattr(route, "endpoint") and hasattr(route, "response_model")
    }
    assert route_map.get(("/api/v1/core/dashboard", ("GET",))) == DashboardSummarySchema


@pytest.mark.asyncio
async def test_dashboard_unauthorized(client):
    response = client.get("/api/v1/core/dashboard")
    assert response.status_code == HTTPStatus.UNAUTHORIZED


@pytest.mark.asyncio
async def test_dashboard_empty_database(client, guest_token):
    response = client.get(
        "/api/v1/core/dashboard",
        headers={"Authorization": f"Bearer {guest_token}"},
    )
    assert response.status_code == HTTPStatus.OK
    data = DashboardSummarySchema.model_validate(response.json())
    assert data.total_printers == 0
    assert data.printers_by_status == []
    assert data.recent_refills == []
    assert data.recent_alerts == []


@pytest.mark.asyncio
async def test_dashboard_populated_counts_and_limits(
    client,
    session,
    guest_token,
    printer: Printer,
    supply_type: SupplyType,
):
    status = await session.get(Status, printer.status_id)
    supply = await session.get(Supply, printer.supply_id)
    assert status is not None
    assert supply is not None

    status_critico = Status(status="Critico", description="Critico")
    status_empty = Status(status="Sem uso", description="Nenhum equipamento")
    session.add_all([status_critico, status_empty])
    await session.flush()

    printer2 = Printer(
        name="Printer 2",
        description="Printer 2 description",
        status_id=status_critico.id,
        supply_id=supply.id,
        department_id=printer.department_id,
        brand="Brand 2",
        model="Model 2",
        ip="192.168.1.99",
        forecast=date.today(),
        last_refill=date.today(),
        last_maintenance=date.today(),
        last_check=date.today(),
    )
    session.add(printer2)
    await session.flush()

    base_date = date(2026, 12, 1)
    total_refills = RECENT_REFILLS_LIMIT + 2
    refills = [
        RefillHistory(
            printer_id=printer.id if i % 2 == 0 else printer2.id,
            date=base_date + timedelta(days=i),
            event_type="Refill",
            supply_id=supply.id,
            description=f"Refill {i}",
        )
        for i in range(total_refills)
    ]
    total_alerts = RECENT_ALERTS_LIMIT + 2
    alerts = [
        AlertHistory(
            printer_id=printer.id if i % 2 == 0 else printer2.id,
            date=base_date + timedelta(days=i),
            alert_type="warning",
            description=f"Alert {i}",
        )
        for i in range(total_alerts)
    ]
    session.add_all(refills + alerts)
    await session.commit()

    response = client.get(
        "/api/v1/core/dashboard",
        headers={"Authorization": f"Bearer {guest_token}"},
    )
    assert response.status_code == HTTPStatus.OK
    data = DashboardSummarySchema.model_validate(response.json())

    expected_total_printers = 2
    assert data.total_printers == expected_total_printers
    counts_by_name = {item.status: item.count for item in data.printers_by_status}
    assert counts_by_name[status.status] == 1
    assert counts_by_name[status_critico.status] == 1
    assert counts_by_name[status_empty.status] == 0

    assert len(data.recent_refills) == RECENT_REFILLS_LIMIT
    assert data.recent_refills[0].date == base_date + timedelta(days=total_refills - 1)
    assert data.recent_refills[-1].date == base_date + timedelta(days=total_refills - RECENT_REFILLS_LIMIT)
    assert data.recent_refills[0].supply_type == supply_type.name
    assert data.recent_refills[0].supply_name == supply.name

    assert len(data.recent_alerts) == RECENT_ALERTS_LIMIT
    assert data.recent_alerts[0].date == base_date + timedelta(days=total_alerts - 1)
    assert data.recent_alerts[-1].date == base_date + timedelta(days=total_alerts - RECENT_ALERTS_LIMIT)
    assert data.recent_alerts[0].description == f"Alert {total_alerts - 1}"
