from datetime import date, timedelta

import pytest
import pytest_asyncio
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.department_model import Department
from app.models.history_model import AlertHistory, PrinterVisit, RefillHistory
from app.models.maintenance_model import PrinterMaintenanceInfo
from app.models.printer_model import Printer, Status
from app.models.supply_model import Supply
from app.schemas.history_schema import VisitPlannedAction, VisitSupplyLevel
from app.services.visit_service import (
    add_business_days,
    generate_due_visit_alerts,
    resolve_effective_refill_forecast,
)

BUSINESS_DAYS_THREE = 3
BUSINESS_DAYS_ZERO = 0
BUSINESS_DAYS_NEGATIVE = -3
RELIABLE_REFILL_COUNT = 3
UNRELIABLE_REFILL_COUNT = 2
EXPECTED_TWO_ALERTS = 2
DEFAULT_PCT = 50.0


@pytest_asyncio.fixture
async def printer2(session: AsyncSession, status: Status, supply: Supply, department: Department) -> Printer:
    second_printer = Printer(
        name="Printer 2",
        description="Printer 2 description",
        status_id=status.id,
        supply_id=supply.id,
        department_id=department.id,
        brand="Brand 2",
        model="Model 2",
        ip="192.168.1.2",
        forecast=None,
        last_refill=date.today(),
        last_maintenance=date.today(),
        last_check=date.today(),
    )
    session.add(second_printer)
    await session.commit()
    await session.refresh(second_printer)
    return second_printer


@pytest.mark.parametrize(
    ("start", "business_days", "expected"),
    [
        (date(2026, 4, 6), BUSINESS_DAYS_THREE, date(2026, 4, 9)),
        (date(2026, 4, 9), BUSINESS_DAYS_THREE, date(2026, 4, 14)),
        (date(2026, 4, 10), BUSINESS_DAYS_THREE, date(2026, 4, 15)),
        (date(2026, 4, 11), BUSINESS_DAYS_THREE, date(2026, 4, 15)),
        (date(2026, 4, 6), BUSINESS_DAYS_ZERO, date(2026, 4, 6)),
        (date(2026, 4, 6), BUSINESS_DAYS_NEGATIVE, date(2026, 4, 6)),
    ],
)
def test_add_business_days(start: date, business_days: int, expected: date):
    assert add_business_days(start, business_days) == expected


def test_resolve_effective_refill_forecast_visit_refill_wins():
    visit_date = date(2026, 4, 10)
    system_date = date(2026, 4, 12)
    manual_date = date(2026, 4, 14)
    open_visit = PrinterVisit(
        printer_id=1,
        visit_date=date(2026, 4, 6),
        supply_level=VisitSupplyLevel.low.value,
        planned_action=VisitPlannedAction.refill.value,
        next_action_date=visit_date,
    )

    result = resolve_effective_refill_forecast(
        printer_forecast=manual_date,
        system_next_refill=system_date,
        refill_count=RELIABLE_REFILL_COUNT,
        open_visit=open_visit,
    )
    assert result == (visit_date, "visit", True)


def test_resolve_effective_refill_forecast_visit_recheck_does_not_override():
    system_date = date(2026, 4, 12)
    manual_date = date(2026, 4, 14)
    open_visit = PrinterVisit(
        printer_id=1,
        visit_date=date(2026, 4, 6),
        supply_level=VisitSupplyLevel.low.value,
        planned_action=VisitPlannedAction.recheck.value,
        next_action_date=date(2026, 4, 8),
    )

    result_system = resolve_effective_refill_forecast(
        printer_forecast=manual_date,
        system_next_refill=system_date,
        refill_count=RELIABLE_REFILL_COUNT,
        open_visit=open_visit,
    )
    assert result_system == (system_date, "system", True)

    result_manual = resolve_effective_refill_forecast(
        printer_forecast=manual_date,
        system_next_refill=system_date,
        refill_count=UNRELIABLE_REFILL_COUNT,
        open_visit=open_visit,
    )
    assert result_manual == (manual_date, "manual", False)


def test_resolve_effective_refill_forecast_system_reliable_wins_manual():
    system_date = date(2026, 4, 12)
    manual_date = date(2026, 4, 14)

    result = resolve_effective_refill_forecast(
        printer_forecast=manual_date,
        system_next_refill=system_date,
        refill_count=RELIABLE_REFILL_COUNT,
        open_visit=None,
    )
    assert result == (system_date, "system", True)


def test_resolve_effective_refill_forecast_unreliable_ignores_system():
    system_date = date(2026, 4, 12)
    manual_date = date(2026, 4, 14)

    assert resolve_effective_refill_forecast(
        printer_forecast=manual_date,
        system_next_refill=system_date,
        refill_count=UNRELIABLE_REFILL_COUNT,
        open_visit=None,
    ) == (manual_date, "manual", False)

    assert resolve_effective_refill_forecast(
        printer_forecast=None,
        system_next_refill=system_date,
        refill_count=UNRELIABLE_REFILL_COUNT,
        open_visit=None,
    ) == (None, None, False)


def test_resolve_effective_refill_forecast_reliable_without_system_falls_back_to_manual_or_none():
    manual_date = date(2026, 4, 14)

    assert resolve_effective_refill_forecast(
        printer_forecast=manual_date,
        system_next_refill=None,
        refill_count=RELIABLE_REFILL_COUNT,
        open_visit=None,
    ) == (manual_date, "manual", True)

    assert resolve_effective_refill_forecast(
        printer_forecast=None,
        system_next_refill=None,
        refill_count=RELIABLE_REFILL_COUNT,
        open_visit=None,
    ) == (None, None, True)


@pytest.mark.asyncio
async def test_generate_due_visit_alerts_due_refill_and_non_refill_and_no_duplicate(
    session: AsyncSession,
    printer: Printer,
    printer2: Printer,
):
    reference_date = date(2026, 4, 8)
    printer.forecast = None
    printer2.forecast = None

    visit_refill = PrinterVisit(
        printer_id=printer.id,
        visit_date=reference_date - timedelta(days=3),
        supply_level=VisitSupplyLevel.low.value,
        planned_action=VisitPlannedAction.refill.value,
        next_action_date=reference_date,
    )
    visit_recheck = PrinterVisit(
        printer_id=printer2.id,
        visit_date=reference_date - timedelta(days=2),
        supply_level=VisitSupplyLevel.low.value,
        planned_action=VisitPlannedAction.recheck.value,
        next_action_date=reference_date - timedelta(days=1),
    )
    session.add_all([visit_refill, visit_recheck])
    await session.commit()

    first_run = await generate_due_visit_alerts(session, today=reference_date)
    assert first_run == {"visit_alerts": EXPECTED_TWO_ALERTS, "refill_warnings": 0}

    alerts = (await session.scalars(select(AlertHistory).order_by(AlertHistory.id))).all()
    assert len(alerts) == EXPECTED_TWO_ALERTS
    alerts_by_printer = {alert.printer_id: alert for alert in alerts}
    assert alerts_by_printer[printer.id].alert_type == "troca_programada"
    assert alerts_by_printer[printer2.id].alert_type == "visita_pendente"

    await session.refresh(visit_refill)
    await session.refresh(visit_recheck)
    assert visit_refill.alerted_at is not None
    assert visit_recheck.alerted_at is not None

    second_run = await generate_due_visit_alerts(session, today=reference_date)
    assert second_run == {"visit_alerts": 0, "refill_warnings": 0}


@pytest.mark.asyncio
async def test_generate_due_visit_alerts_maintenance_generates_visita_pendente(
    session: AsyncSession,
    printer: Printer,
):
    reference_date = date(2026, 4, 8)
    printer.forecast = None
    visit = PrinterVisit(
        printer_id=printer.id,
        visit_date=reference_date - timedelta(days=1),
        supply_level=VisitSupplyLevel.ok.value,
        planned_action=VisitPlannedAction.maintenance.value,
        next_action_date=reference_date,
    )
    session.add(visit)
    await session.commit()

    result = await generate_due_visit_alerts(session, today=reference_date)
    assert result == {"visit_alerts": 1, "refill_warnings": 0}

    alert = await session.scalar(select(AlertHistory).where(AlertHistory.printer_id == printer.id))
    assert alert is not None
    assert alert.alert_type == "visita_pendente"


@pytest.mark.asyncio
async def test_generate_due_visit_alerts_captures_weekend_visits_on_monday(
    session: AsyncSession,
    printer: Printer,
    printer2: Printer,
):
    saturday = date(2026, 4, 11)
    sunday = date(2026, 4, 12)
    monday = date(2026, 4, 13)
    printer.forecast = None
    printer2.forecast = None

    session.add_all([
        PrinterVisit(
            printer_id=printer.id,
            visit_date=date(2026, 4, 8),
            supply_level=VisitSupplyLevel.low.value,
            planned_action=VisitPlannedAction.refill.value,
            next_action_date=saturday,
        ),
        PrinterVisit(
            printer_id=printer2.id,
            visit_date=date(2026, 4, 8),
            supply_level=VisitSupplyLevel.low.value,
            planned_action=VisitPlannedAction.recheck.value,
            next_action_date=sunday,
        ),
    ])
    await session.commit()

    result = await generate_due_visit_alerts(session, today=monday)
    assert result == {"visit_alerts": EXPECTED_TWO_ALERTS, "refill_warnings": 0}

    alerts = (await session.scalars(select(AlertHistory).order_by(AlertHistory.id))).all()
    assert len(alerts) == EXPECTED_TWO_ALERTS
    assert all(alert.date == monday for alert in alerts)


@pytest.mark.asyncio
async def test_generate_due_visit_alerts_refill_warning_manual_and_system(
    session: AsyncSession,
    printer: Printer,
    printer2: Printer,
    supply: Supply,
):
    friday = date(2026, 4, 10)
    wednesday_next_week = date(2026, 4, 15)

    printer.forecast = wednesday_next_week
    printer2.forecast = None
    session.add(
        PrinterMaintenanceInfo(
            printer_id=printer2.id,
            last_update=friday,
            next_refill=wednesday_next_week,
            next_cleaning=None,
            refill_percentage=DEFAULT_PCT,
            cleaning_percentage=DEFAULT_PCT,
        )
    )
    for idx in range(RELIABLE_REFILL_COUNT):
        session.add(
            RefillHistory(
                printer_id=printer2.id,
                date=friday - timedelta(days=30 * (idx + 1)),
                event_type="Refill",
                supply_id=supply.id,
                description=None,
            )
        )
    await session.commit()

    result = await generate_due_visit_alerts(session, today=friday)
    assert result == {"visit_alerts": 0, "refill_warnings": EXPECTED_TWO_ALERTS}

    alerts = (await session.scalars(select(AlertHistory).order_by(AlertHistory.id))).all()
    alerts_by_printer = {alert.printer_id: alert for alert in alerts}
    assert alerts_by_printer[printer.id].alert_type == "recarga_proxima"
    assert "estimativa técnica" in (alerts_by_printer[printer.id].description or "")
    assert alerts_by_printer[printer2.id].alert_type == "recarga_proxima"
    assert "previsão do sistema" in (alerts_by_printer[printer2.id].description or "")


@pytest.mark.asyncio
async def test_generate_due_visit_alerts_skips_refill_warning_when_open_visit_exists(
    session: AsyncSession,
    printer: Printer,
):
    monday = date(2026, 4, 6)
    printer.forecast = date(2026, 4, 8)
    session.add(
        PrinterVisit(
            printer_id=printer.id,
            visit_date=monday,
            supply_level=VisitSupplyLevel.low.value,
            planned_action=VisitPlannedAction.recheck.value,
            next_action_date=date(2026, 4, 20),
        )
    )
    await session.commit()

    result = await generate_due_visit_alerts(session, today=monday)
    assert result == {"visit_alerts": 0, "refill_warnings": 0}


@pytest.mark.asyncio
async def test_generate_due_visit_alerts_skips_refill_warning_beyond_three_business_days(
    session: AsyncSession,
    printer: Printer,
    printer2: Printer,
    supply: Supply,
):
    friday = date(2026, 4, 10)
    thursday_next_week = date(2026, 4, 16)

    printer.forecast = thursday_next_week
    printer2.forecast = None
    session.add(
        PrinterMaintenanceInfo(
            printer_id=printer2.id,
            last_update=friday,
            next_refill=thursday_next_week,
            next_cleaning=None,
            refill_percentage=DEFAULT_PCT,
            cleaning_percentage=DEFAULT_PCT,
        )
    )
    for idx in range(RELIABLE_REFILL_COUNT):
        session.add(
            RefillHistory(
                printer_id=printer2.id,
                date=friday - timedelta(days=30 * (idx + 1)),
                event_type="Refill",
                supply_id=supply.id,
                description=None,
            )
        )
    await session.commit()

    result = await generate_due_visit_alerts(session, today=friday)
    assert result == {"visit_alerts": 0, "refill_warnings": 0}


@pytest.mark.asyncio
async def test_generate_due_visit_alerts_cycle_deduplication_and_retrigger(
    session: AsyncSession,
    printer: Printer,
    printer2: Printer,
    supply: Supply,
):
    day_1 = date(2026, 4, 6)
    day_2 = date(2026, 4, 7)
    day_3 = date(2026, 4, 8)
    target_forecast = date(2026, 4, 9)

    printer.forecast = target_forecast
    printer2.forecast = target_forecast
    await session.commit()

    first_run = await generate_due_visit_alerts(session, today=day_1)
    assert first_run == {"visit_alerts": 0, "refill_warnings": EXPECTED_TWO_ALERTS}

    next_day_run = await generate_due_visit_alerts(session, today=day_2)
    assert next_day_run == {"visit_alerts": 0, "refill_warnings": 0}

    session.add(
        RefillHistory(
            printer_id=printer.id,
            date=day_2,
            event_type="Refill",
            supply_id=supply.id,
            description=None,
        )
    )
    session.add(
        PrinterVisit(
            printer_id=printer2.id,
            visit_date=day_2,
            supply_level=VisitSupplyLevel.low.value,
            planned_action=VisitPlannedAction.none.value,
            next_action_date=None,
        )
    )
    await session.commit()

    retriggered_run = await generate_due_visit_alerts(session, today=day_3)
    assert retriggered_run == {"visit_alerts": 0, "refill_warnings": EXPECTED_TWO_ALERTS}
