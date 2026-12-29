from datetime import date

from sqlalchemy import and_, case, exists, func, literal, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_config
from app.models.department_model import Department
from app.models.history_model import AlertHistory, PrinterVisit, RefillHistory
from app.models.maintenance_model import PrinterMaintenanceInfo
from app.models.printer_model import Printer, Status
from app.models.supply_model import Supply, SupplyType
from app.schemas.dashboard_schema import (
    DashboardPendingVisitSchema,
    DashboardRecentAlertSchema,
    DashboardRecentRefillSchema,
    DashboardRefillWarningSchema,
    DashboardStatusCountSchema,
    DashboardSummarySchema,
)
from app.schemas.history_schema import VisitPlannedAction
from app.services.visit_service import add_business_days

RECENT_REFILLS_LIMIT = 5
RECENT_ALERTS_LIMIT = 4
UPCOMING_VISITS_LIMIT = 6
UPCOMING_REFILL_WARNINGS_LIMIT = 6


async def _get_upcoming_refill_warnings(
    session: AsyncSession,
    warning_cutoff: date,
    min_refill_count: int,
) -> list[DashboardRefillWarningSchema]:
    open_visit_exists = exists(
        select(1).where(
            PrinterVisit.printer_id == Printer.id,
            PrinterVisit.planned_action != VisitPlannedAction.none.value,
            PrinterVisit.resolved_at.is_(None),
        )
    )
    refill_counts = (
        select(
            RefillHistory.printer_id,
            func.count(RefillHistory.id).label("refill_count"),
        )
        .group_by(RefillHistory.printer_id)
        .subquery()
    )
    is_reliable_expr = func.coalesce(refill_counts.c.refill_count, 0) >= min_refill_count
    has_system_forecast = and_(is_reliable_expr, PrinterMaintenanceInfo.next_refill.is_not(None))
    forecast_cte = (
        select(
            Printer.id.label("printer_id"),
            Printer.name.label("printer_name"),
            Department.name.label("department_name"),
            case((has_system_forecast, PrinterMaintenanceInfo.next_refill), else_=Printer.forecast).label(
                "estimated_date"
            ),
            case((has_system_forecast, literal("system")), else_=literal("manual")).label("forecast_source"),
        )
        .join(Department, Printer.department_id == Department.id)
        .outerjoin(PrinterMaintenanceInfo, PrinterMaintenanceInfo.printer_id == Printer.id)
        .outerjoin(refill_counts, refill_counts.c.printer_id == Printer.id)
        .where(~open_visit_exists)
        .subquery()
    )
    refill_warnings_stmt = (
        select(
            forecast_cte.c.printer_id,
            forecast_cte.c.printer_name,
            forecast_cte.c.department_name,
            forecast_cte.c.estimated_date,
            forecast_cte.c.forecast_source,
        )
        .where(
            forecast_cte.c.estimated_date.is_not(None),
            forecast_cte.c.estimated_date <= warning_cutoff,
        )
        .order_by(forecast_cte.c.estimated_date.asc(), forecast_cte.c.printer_id.asc())
        .limit(UPCOMING_REFILL_WARNINGS_LIMIT)
    )
    refill_warning_rows = (await session.execute(refill_warnings_stmt)).all()
    return [
        DashboardRefillWarningSchema(
            printer_id=row.printer_id,
            printer_name=row.printer_name,
            department_name=row.department_name,
            estimated_date=row.estimated_date,
            forecast_source=row.forecast_source,
        )
        for row in refill_warning_rows
    ]


async def _get_visit_dashboard_data(
    session: AsyncSession,
    today: date,
) -> tuple[list[DashboardPendingVisitSchema], int, list[DashboardRefillWarningSchema]]:
    cfg = get_config()
    warning_cutoff = add_business_days(today, cfg.REFILL_WARNING_BUSINESS_DAYS)

    upcoming_visits_stmt = (
        select(
            PrinterVisit.id,
            PrinterVisit.printer_id,
            Printer.name.label("printer_name"),
            Department.name.label("department_name"),
            PrinterVisit.visit_date,
            PrinterVisit.supply_level,
            PrinterVisit.planned_action,
            PrinterVisit.next_action_date,
        )
        .join(Printer, PrinterVisit.printer_id == Printer.id)
        .join(Department, Printer.department_id == Department.id)
        .where(
            PrinterVisit.planned_action != VisitPlannedAction.none.value,
            PrinterVisit.resolved_at.is_(None),
            PrinterVisit.next_action_date.is_not(None),
        )
        .order_by(PrinterVisit.next_action_date.asc(), PrinterVisit.id.asc())
        .limit(UPCOMING_VISITS_LIMIT)
    )
    upcoming_visit_rows = (await session.execute(upcoming_visits_stmt)).all()
    upcoming_visits = [
        DashboardPendingVisitSchema(
            id=row.id,
            printer_id=row.printer_id,
            printer_name=row.printer_name,
            department_name=row.department_name,
            visit_date=row.visit_date,
            supply_level=row.supply_level,
            planned_action=row.planned_action,
            next_action_date=row.next_action_date,
        )
        for row in upcoming_visit_rows
    ]

    overdue_visits_count = (
        await session.scalar(
            select(func.count(PrinterVisit.id)).where(
                PrinterVisit.planned_action != VisitPlannedAction.none.value,
                PrinterVisit.resolved_at.is_(None),
                PrinterVisit.next_action_date.is_not(None),
                PrinterVisit.next_action_date < today,
            )
        )
        or 0
    )

    upcoming_refill_warnings = await _get_upcoming_refill_warnings(
        session, warning_cutoff, cfg.RELIABLE_REFILL_MIN_COUNT
    )
    return upcoming_visits, overdue_visits_count, upcoming_refill_warnings


async def get_dashboard_summary(session: AsyncSession) -> DashboardSummarySchema:
    status_stmt = (
        select(
            Status.id.label("status_id"),
            Status.status,
            func.count(Printer.status_id).label("count"),
        )
        .outerjoin(Printer, Printer.status_id == Status.id)
        .group_by(Status.id, Status.status)
        .order_by(Status.id.asc())
    )
    status_rows = (await session.execute(status_stmt)).all()
    printers_by_status = [
        DashboardStatusCountSchema(status_id=row.status_id, status=row.status, count=row.count) for row in status_rows
    ]

    refills_stmt = (
        select(
            RefillHistory.id,
            RefillHistory.printer_id,
            Printer.name.label("printer_name"),
            RefillHistory.date,
            RefillHistory.event_type,
            SupplyType.name.label("supply_type"),
            Supply.name.label("supply_name"),
        )
        .join(Printer, RefillHistory.printer_id == Printer.id)
        .join(Supply, RefillHistory.supply_id == Supply.id)
        .join(SupplyType, Supply.supply_type_id == SupplyType.id)
        .order_by(RefillHistory.date.desc(), RefillHistory.id.desc())
        .limit(RECENT_REFILLS_LIMIT)
    )
    refill_rows = (await session.execute(refills_stmt)).all()
    recent_refills = [
        DashboardRecentRefillSchema(
            id=row.id,
            printer_id=row.printer_id,
            printer_name=row.printer_name,
            date=row.date,
            event_type=row.event_type,
            supply_type=row.supply_type,
            supply_name=row.supply_name,
        )
        for row in refill_rows
    ]

    alerts_stmt = (
        select(
            AlertHistory.id,
            AlertHistory.printer_id,
            Printer.name.label("printer_name"),
            AlertHistory.date,
            AlertHistory.alert_type,
            AlertHistory.description,
        )
        .join(Printer, AlertHistory.printer_id == Printer.id)
        .order_by(AlertHistory.date.desc(), AlertHistory.id.desc())
        .limit(RECENT_ALERTS_LIMIT)
    )
    alert_rows = (await session.execute(alerts_stmt)).all()
    recent_alerts = [
        DashboardRecentAlertSchema(
            id=row.id,
            printer_id=row.printer_id,
            printer_name=row.printer_name,
            date=row.date,
            alert_type=row.alert_type,
            description=row.description,
        )
        for row in alert_rows
    ]

    upcoming_visits, overdue_visits_count, upcoming_refill_warnings = await _get_visit_dashboard_data(
        session, date.today()
    )

    return DashboardSummarySchema(
        total_printers=sum(item.count for item in printers_by_status),
        printers_by_status=printers_by_status,
        recent_refills=recent_refills,
        recent_alerts=recent_alerts,
        upcoming_visits=upcoming_visits,
        overdue_visits_count=overdue_visits_count,
        upcoming_refill_warnings=upcoming_refill_warnings,
    )
