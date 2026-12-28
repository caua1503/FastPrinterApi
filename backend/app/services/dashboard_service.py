from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.history_model import AlertHistory, RefillHistory
from app.models.printer_model import Printer, Status
from app.models.supply_model import Supply, SupplyType
from app.schemas.dashboard_schema import (
    DashboardRecentAlertSchema,
    DashboardRecentRefillSchema,
    DashboardStatusCountSchema,
    DashboardSummarySchema,
)

RECENT_REFILLS_LIMIT = 5
RECENT_ALERTS_LIMIT = 4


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

    return DashboardSummarySchema(
        total_printers=sum(item.count for item in printers_by_status),
        printers_by_status=printers_by_status,
        recent_refills=recent_refills,
        recent_alerts=recent_alerts,
    )
