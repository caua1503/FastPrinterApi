from datetime import date, datetime, timedelta, timezone
from http import HTTPStatus

import pytest

from app.config import get_config
from app.main import app
from app.models.history_model import AlertHistory, PrinterVisit, RefillHistory
from app.models.maintenance_model import PrinterMaintenanceInfo
from app.models.printer_model import Printer, Status
from app.models.supply_model import Supply, SupplyType
from app.schemas.dashboard_schema import DashboardSummarySchema
from app.services.dashboard_service import (
    RECENT_ALERTS_LIMIT,
    RECENT_REFILLS_LIMIT,
    UPCOMING_REFILL_WARNINGS_LIMIT,
    UPCOMING_VISITS_LIMIT,
)
from app.services.visit_service import add_business_days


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
    assert data.upcoming_visits == []
    assert data.overdue_visits_count == 0
    assert data.upcoming_refill_warnings == []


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


def _build_printer(
    name: str,
    status_id: int,
    supply_id: int,
    department_id: int,
    forecast: date | None,
) -> Printer:
    return Printer(
        name=name,
        description=f"{name} description",
        status_id=status_id,
        supply_id=supply_id,
        department_id=department_id,
        brand="Brand",
        model="Model",
        connection_type="local",
        forecast=forecast,
        last_refill=None,
        last_maintenance=None,
        last_check=None,
    )


async def _seed_visits_and_warnings(
    session,
    status_id: int,
    supply_id: int,
    department_id: int,
    today: date,
) -> tuple[list[PrinterVisit], int, Printer, Printer, set[int]]:
    cfg = get_config()
    manual_date = add_business_days(today, 1)
    warning_cutoff = add_business_days(today, cfg.REFILL_WARNING_BUSINESS_DAYS)
    outside_window = add_business_days(today, cfg.REFILL_WARNING_BUSINESS_DAYS + 1)
    overdue_offsets = (-3, -1, -1)
    all_offsets = overdue_offsets + tuple(range(UPCOMING_VISITS_LIMIT - 1))

    visit_printers = [
        _build_printer(f"Visit Printer {idx}", status_id, supply_id, department_id, warning_cutoff)
        for idx in range(len(all_offsets))
    ]
    system_printer = _build_printer("System Warning", status_id, supply_id, department_id, outside_window)
    manual_printer = _build_printer("Manual Warning", status_id, supply_id, department_id, manual_date)
    extra_manual = [
        _build_printer(f"Cutoff Warning {idx}", status_id, supply_id, department_id, warning_cutoff)
        for idx in range(UPCOMING_REFILL_WARNINGS_LIMIT)
    ]
    outside_printer = _build_printer("Outside Window", status_id, supply_id, department_id, outside_window)
    resolved_printer = _build_printer("Resolved Visit Printer", status_id, supply_id, department_id, outside_window)
    session.add_all([
        *visit_printers,
        system_printer,
        manual_printer,
        *extra_manual,
        outside_printer,
        resolved_printer,
    ])
    await session.flush()

    open_visits = [
        PrinterVisit(
            printer_id=p.id,
            visit_date=today - timedelta(days=4),
            supply_level="low",
            planned_action="refill" if idx == 0 else "recheck",
            next_action_date=today + timedelta(days=offset),
            notes="Secret note",
        )
        for idx, (p, offset) in enumerate(zip(visit_printers, all_offsets, strict=True))
    ]
    session.add_all([
        *open_visits,
        PrinterVisit(
            printer_id=resolved_printer.id,
            visit_date=today - timedelta(days=5),
            supply_level="low",
            planned_action="refill",
            next_action_date=today - timedelta(days=2),
            notes="Secret resolved note",
            resolved_at=datetime.now(timezone.utc).replace(tzinfo=None),
            resolved_reason="manual",
        ),
        PrinterVisit(
            printer_id=outside_printer.id,
            visit_date=today,
            supply_level="ok",
            planned_action="none",
            next_action_date=None,
            notes="Secret none note",
        ),
        PrinterMaintenanceInfo(
            printer_id=system_printer.id,
            last_update=today,
            next_refill=today,
            next_cleaning=None,
            refill_percentage=0.0,
            cleaning_percentage=0.0,
        ),
        PrinterMaintenanceInfo(
            printer_id=manual_printer.id,
            last_update=today,
            next_refill=outside_window,
            next_cleaning=None,
            refill_percentage=0.0,
            cleaning_percentage=0.0,
        ),
        *[
            RefillHistory(
                printer_id=system_printer.id,
                date=today - timedelta(days=idx + 1),
                event_type="Refill",
                supply_id=supply_id,
                description=f"Sys refill {idx}",
            )
            for idx in range(cfg.RELIABLE_REFILL_MIN_COUNT)
        ],
        *[
            RefillHistory(
                printer_id=manual_printer.id,
                date=today - timedelta(days=idx + 1),
                event_type="Refill",
                supply_id=supply_id,
                description=f"Man refill {idx}",
            )
            for idx in range(cfg.RELIABLE_REFILL_MIN_COUNT - 1)
        ],
    ])
    await session.commit()
    excluded_ids = {p.id for p in visit_printers} | {outside_printer.id, resolved_printer.id}
    return open_visits, len(overdue_offsets), system_printer, manual_printer, excluded_ids


@pytest.mark.asyncio
async def test_dashboard_visits_overdue_privacy_and_refill_warnings(  # noqa: PLR0913, PLR0917
    client,
    session,
    guest_token,
    status: Status,
    supply: Supply,
    department,
):
    today = date.today()
    warning_cutoff = add_business_days(today, get_config().REFILL_WARNING_BUSINESS_DAYS)
    open_visits, expected_overdue, system_printer, manual_printer, excluded_ids = await _seed_visits_and_warnings(
        session, status.id, supply.id, department.id, today
    )

    response = client.get(
        "/api/v1/core/dashboard",
        headers={"Authorization": f"Bearer {guest_token}"},
    )
    assert response.status_code == HTTPStatus.OK
    payload = response.json()
    data = DashboardSummarySchema.model_validate(payload)

    assert data.overdue_visits_count == expected_overdue
    assert len(data.upcoming_visits) == UPCOMING_VISITS_LIMIT
    assert all("notes" not in item for item in payload["upcoming_visits"])

    expected_visit_ids = [
        visit.id
        for visit in sorted(open_visits, key=lambda item: (item.next_action_date, item.id))[:UPCOMING_VISITS_LIMIT]
    ]
    assert [item.id for item in data.upcoming_visits] == expected_visit_ids
    assert all(item.department_name == department.name for item in data.upcoming_visits)

    assert len(data.upcoming_refill_warnings) == UPCOMING_REFILL_WARNINGS_LIMIT
    assert {item.printer_id for item in data.upcoming_refill_warnings}.isdisjoint(excluded_ids)
    assert data.upcoming_refill_warnings[0].printer_id == system_printer.id
    assert data.upcoming_refill_warnings[0].forecast_source == "system"
    assert data.upcoming_refill_warnings[0].estimated_date == today
    assert data.upcoming_refill_warnings[1].printer_id == manual_printer.id
    assert data.upcoming_refill_warnings[1].forecast_source == "manual"
    assert data.upcoming_refill_warnings[1].estimated_date == manual_printer.forecast
    assert all(item.estimated_date <= warning_cutoff for item in data.upcoming_refill_warnings)
    assert [(item.estimated_date, item.printer_id) for item in data.upcoming_refill_warnings] == sorted(
        (item.estimated_date, item.printer_id) for item in data.upcoming_refill_warnings
    )
