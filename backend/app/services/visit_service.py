from datetime import date, datetime, timedelta, timezone
from http import HTTPStatus
from typing import Literal, Optional

from fastapi import HTTPException
from sqlalchemy import exists, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_config
from app.models.history_model import AlertHistory, PrinterVisit, RefillHistory
from app.models.maintenance_model import PrinterMaintenanceInfo
from app.models.printer_model import Printer
from app.models.user_model import User
from app.schemas.filter_schema import FilterPrinterVisit, OrderBy
from app.schemas.history_schema import (
    ListPrinterVisitSchema,
    PrinterVisitCreateSchema,
    PrinterVisitSchemaDB,
    PrinterVisitUpdateSchema,
    VisitPlannedAction,
    VisitResolvedReason,
)

FRIDAY_WEEKDAY_LIMIT = 5
REFILL_WARNING_ALERT_TYPE = "recarga_proxima"
ACTION_LABELS = {
    VisitPlannedAction.recheck.value: "reverificação",
    VisitPlannedAction.refill.value: "recarga/troca",
    VisitPlannedAction.maintenance.value: "manutenção",
}


def _utcnow_naive() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def add_business_days(start: date, business_days: int) -> date:
    if business_days <= 0:
        return start
    current = start
    remaining = business_days
    while remaining > 0:
        current += timedelta(days=1)
        if current.weekday() < FRIDAY_WEEKDAY_LIMIT:
            remaining -= 1
    return current


def resolve_effective_refill_forecast(
    printer_forecast: Optional[date],
    system_next_refill: Optional[date],
    refill_count: int,
    open_visit: Optional[PrinterVisit],
) -> tuple[Optional[date], Optional[Literal["visit", "system", "manual"]], bool]:
    is_reliable = refill_count >= get_config().RELIABLE_REFILL_MIN_COUNT
    if (
        open_visit is not None
        and open_visit.planned_action == VisitPlannedAction.refill.value
        and open_visit.next_action_date is not None
    ):
        return (open_visit.next_action_date, "visit", is_reliable)
    if is_reliable and system_next_refill is not None:
        return (system_next_refill, "system", True)
    if printer_forecast is not None:
        return (printer_forecast, "manual", is_reliable)
    return (None, None, is_reliable)


async def get_printers_forecast_context(
    session: AsyncSession,
    printer_ids: list[int],
) -> tuple[dict[int, PrinterVisit], dict[int, Optional[date]], dict[int, int]]:
    if not printer_ids:
        return {}, {}, {}

    open_visits_rows = (
        await session.scalars(
            select(PrinterVisit).where(
                PrinterVisit.printer_id.in_(printer_ids),
                PrinterVisit.planned_action != VisitPlannedAction.none.value,
                PrinterVisit.resolved_at.is_(None),
            )
        )
    ).all()
    open_visits_by_printer = {visit.printer_id: visit for visit in open_visits_rows}

    maintenance_rows = (
        await session.execute(
            select(PrinterMaintenanceInfo.printer_id, PrinterMaintenanceInfo.next_refill).where(
                PrinterMaintenanceInfo.printer_id.in_(printer_ids)
            )
        )
    ).all()
    system_next_refill_by_printer = {row.printer_id: row.next_refill for row in maintenance_rows}

    refill_count_rows = (
        await session.execute(
            select(RefillHistory.printer_id, func.count(RefillHistory.id))
            .where(RefillHistory.printer_id.in_(printer_ids))
            .group_by(RefillHistory.printer_id)
        )
    ).all()
    refill_counts_by_printer = {row[0]: int(row[1]) for row in refill_count_rows}

    return open_visits_by_printer, system_next_refill_by_printer, refill_counts_by_printer


async def _collect_due_visit_alerts(
    session: AsyncSession,
    reference_date: date,
    now_naive: datetime,
) -> list[AlertHistory]:
    due_rows = (
        await session.execute(
            select(PrinterVisit, Printer.name)
            .join(Printer, PrinterVisit.printer_id == Printer.id)
            .where(
                PrinterVisit.planned_action != VisitPlannedAction.none.value,
                PrinterVisit.resolved_at.is_(None),
                PrinterVisit.next_action_date.is_not(None),
                PrinterVisit.next_action_date <= reference_date,
                PrinterVisit.alerted_at.is_(None),
            )
        )
    ).all()

    alerts: list[AlertHistory] = []
    for visit, printer_name in due_rows:
        alert_type = (
            "troca_programada" if visit.planned_action == VisitPlannedAction.refill.value else "visita_pendente"
        )
        action_label = ACTION_LABELS.get(visit.planned_action, visit.planned_action)
        alerts.append(
            AlertHistory(
                printer_id=visit.printer_id,
                date=reference_date,
                alert_type=alert_type,
                description=(
                    f"Impressora {printer_name}: {action_label} programada para {visit.next_action_date:%d/%m/%Y}."
                ),
            )
        )
        visit.alerted_at = now_naive
    return alerts


async def _collect_refill_warning_alerts(
    session: AsyncSession,
    reference_date: date,
    warning_cutoff: date,
) -> list[AlertHistory]:
    open_visit_exists = exists(
        select(1).where(
            PrinterVisit.printer_id == Printer.id,
            PrinterVisit.planned_action != VisitPlannedAction.none.value,
            PrinterVisit.resolved_at.is_(None),
        )
    )
    refill_stats = (
        select(
            RefillHistory.printer_id,
            func.count(RefillHistory.id).label("refill_count"),
            func.max(RefillHistory.date).label("last_refill_date"),
        )
        .group_by(RefillHistory.printer_id)
        .subquery()
    )
    visit_stats = (
        select(
            PrinterVisit.printer_id,
            func.max(PrinterVisit.visit_date).label("last_visit_date"),
        )
        .group_by(PrinterVisit.printer_id)
        .subquery()
    )
    alert_stats = (
        select(
            AlertHistory.printer_id,
            func.max(AlertHistory.date).label("last_alert_date"),
        )
        .where(AlertHistory.alert_type == REFILL_WARNING_ALERT_TYPE)
        .group_by(AlertHistory.printer_id)
        .subquery()
    )

    eligible_rows = (
        await session.execute(
            select(
                Printer.id,
                Printer.name,
                Printer.forecast,
                PrinterMaintenanceInfo.next_refill,
                func.coalesce(refill_stats.c.refill_count, 0).label("refill_count"),
                refill_stats.c.last_refill_date,
                visit_stats.c.last_visit_date,
                alert_stats.c.last_alert_date,
            )
            .outerjoin(PrinterMaintenanceInfo, PrinterMaintenanceInfo.printer_id == Printer.id)
            .outerjoin(refill_stats, refill_stats.c.printer_id == Printer.id)
            .outerjoin(visit_stats, visit_stats.c.printer_id == Printer.id)
            .outerjoin(alert_stats, alert_stats.c.printer_id == Printer.id)
            .where(~open_visit_exists)
        )
    ).all()

    alerts: list[AlertHistory] = []
    for row in eligible_rows:
        effective_date, source, _ = resolve_effective_refill_forecast(
            row.forecast,
            row.next_refill,
            int(row.refill_count),
            open_visit=None,
        )
        if effective_date is None or effective_date > warning_cutoff:
            continue

        cycle_dates = [d for d in (row.last_refill_date, row.last_visit_date) if d is not None]
        last_cycle_event = max(cycle_dates) if cycle_dates else None
        if row.last_alert_date is not None and (last_cycle_event is None or row.last_alert_date >= last_cycle_event):
            continue

        source_label = "estimativa técnica" if source == "manual" else "previsão do sistema"
        alerts.append(
            AlertHistory(
                printer_id=row.id,
                date=reference_date,
                alert_type=REFILL_WARNING_ALERT_TYPE,
                description=(
                    f"Impressora {row.name} provavelmente está próxima do fim do insumo "
                    f"({source_label} para {effective_date:%d/%m/%Y}) — verifique o nível."
                ),
            )
        )
    return alerts


async def generate_due_visit_alerts(session: AsyncSession, today: Optional[date] = None) -> dict[str, int]:
    reference_date = today or date.today()
    warning_cutoff = add_business_days(reference_date, get_config().REFILL_WARNING_BUSINESS_DAYS)
    now_naive = _utcnow_naive()

    visit_alerts = await _collect_due_visit_alerts(session, reference_date, now_naive)
    refill_warnings = await _collect_refill_warning_alerts(session, reference_date, warning_cutoff)

    all_alerts = visit_alerts + refill_warnings
    if all_alerts:
        session.add_all(all_alerts)
    await session.commit()
    return {"visit_alerts": len(visit_alerts), "refill_warnings": len(refill_warnings)}


async def _recalculate_printer_last_check(session: AsyncSession, printer: Printer) -> None:
    printer.last_check = await session.scalar(
        select(func.max(PrinterVisit.visit_date)).where(PrinterVisit.printer_id == printer.id)
    )


async def close_open_visits_for_printer(
    session: AsyncSession,
    printer_id: int,
    allowed_actions: tuple[str, ...],
    reason: str,
    event_date: Optional[date] = None,
) -> None:
    stmt = (
        update(PrinterVisit)
        .where(
            PrinterVisit.printer_id == printer_id,
            PrinterVisit.planned_action.in_(allowed_actions),
            PrinterVisit.resolved_at.is_(None),
        )
        .values(resolved_at=_utcnow_naive(), resolved_reason=reason)
    )
    if event_date is not None:
        stmt = stmt.where(PrinterVisit.visit_date <= event_date)
    await session.execute(stmt)


async def list_printer_visits(session: AsyncSession, filters: FilterPrinterVisit) -> ListPrinterVisitSchema:
    query = select(PrinterVisit)

    if filters.printer_id is not None:
        query = query.where(PrinterVisit.printer_id == filters.printer_id)

    if filters.only_open is True:
        query = query.where(
            PrinterVisit.planned_action != VisitPlannedAction.none.value,
            PrinterVisit.resolved_at.is_(None),
        )

    if filters.due_until is not None:
        query = query.where(
            PrinterVisit.next_action_date.is_not(None),
            PrinterVisit.next_action_date <= filters.due_until,
        )

    if filters.time_start is not None:
        query = query.where(PrinterVisit.visit_date >= filters.time_start)

    if filters.time_end is not None:
        query = query.where(PrinterVisit.visit_date <= filters.time_end)

    total = await session.scalar(select(func.count()).select_from(query.subquery())) or 0
    if not total:
        return ListPrinterVisitSchema(total=0, visits=[])

    if filters.only_open is True:
        query = query.order_by(PrinterVisit.next_action_date.asc(), PrinterVisit.id.asc())
    elif filters.order_by == OrderBy.asc:
        query = query.order_by(PrinterVisit.visit_date.asc(), PrinterVisit.id.asc())
    else:
        query = query.order_by(PrinterVisit.visit_date.desc(), PrinterVisit.id.desc())

    visits = (await session.scalars(query.limit(filters.limit).offset(filters.offset))).all()
    return ListPrinterVisitSchema(
        total=total,
        visits=[PrinterVisitSchemaDB.model_validate(visit) for visit in visits],
    )


async def get_printer_visit_by_id(session: AsyncSession, visit_id: int) -> PrinterVisit:
    visit = await session.scalar(select(PrinterVisit).where(PrinterVisit.id == visit_id))
    if not visit:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="Visit not found")
    return visit


async def create_printer_visit(
    session: AsyncSession,
    payload: PrinterVisitCreateSchema,
    current_user: User,
) -> PrinterVisit:
    printer = await session.scalar(select(Printer).where(Printer.id == payload.printer_id))
    if not printer:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="Printer not found")

    await close_open_visits_for_printer(
        session,
        printer.id,
        (
            VisitPlannedAction.recheck.value,
            VisitPlannedAction.refill.value,
            VisitPlannedAction.maintenance.value,
        ),
        VisitResolvedReason.new_visit.value,
    )

    new_visit = PrinterVisit(
        printer_id=printer.id,
        user_id=current_user.id,
        visit_date=payload.visit_date,
        supply_level=payload.supply_level.value,
        planned_action=payload.planned_action.value,
        next_action_date=payload.next_action_date,
        notes=payload.notes,
    )
    session.add(new_visit)

    printer.last_check = (
        payload.visit_date if printer.last_check is None else max(printer.last_check, payload.visit_date)
    )
    if payload.estimated_refill_date is not None:
        printer.forecast = payload.estimated_refill_date

    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status_code=HTTPStatus.CONFLICT, detail="Visit integrity error") from exc

    await session.refresh(new_visit)
    return new_visit


async def update_printer_visit(
    session: AsyncSession,
    visit_id: int,
    payload: PrinterVisitUpdateSchema,
) -> PrinterVisit:
    visit = await session.scalar(select(PrinterVisit).where(PrinterVisit.id == visit_id))
    if not visit:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="Visit not found")

    printer = await session.scalar(select(Printer).where(Printer.id == visit.printer_id))
    if not printer:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="Printer not found")

    effective_visit_date = payload.visit_date if payload.visit_date is not None else visit.visit_date
    effective_supply_level = payload.supply_level.value if payload.supply_level is not None else visit.supply_level
    effective_planned_action = (
        payload.planned_action.value if payload.planned_action is not None else visit.planned_action
    )
    effective_next_action_date = (
        payload.next_action_date if "next_action_date" in payload.model_fields_set else visit.next_action_date
    )
    effective_notes = payload.notes if "notes" in payload.model_fields_set else visit.notes

    if effective_planned_action == VisitPlannedAction.none.value:
        effective_next_action_date = None
    else:
        if effective_next_action_date is None:
            raise HTTPException(
                status_code=HTTPStatus.UNPROCESSABLE_ENTITY,
                detail="next_action_date is required when planned_action is not none",
            )
        if effective_next_action_date < effective_visit_date:
            raise HTTPException(
                status_code=HTTPStatus.UNPROCESSABLE_ENTITY,
                detail="next_action_date cannot be earlier than visit_date",
            )

    previous_next_action_date = visit.next_action_date

    visit.visit_date = effective_visit_date
    visit.supply_level = effective_supply_level
    visit.planned_action = effective_planned_action
    visit.next_action_date = effective_next_action_date
    visit.notes = effective_notes

    if (
        effective_next_action_date is not None
        and effective_next_action_date > date.today()
        and effective_next_action_date != previous_next_action_date
    ):
        visit.alerted_at = None

    try:
        await session.flush()
        await _recalculate_printer_last_check(session, printer)
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status_code=HTTPStatus.CONFLICT, detail="Visit integrity error") from exc

    await session.refresh(visit)
    return visit


async def resolve_printer_visit(session: AsyncSession, visit_id: int) -> PrinterVisit:
    visit = await session.scalar(select(PrinterVisit).where(PrinterVisit.id == visit_id))
    if not visit:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="Visit not found")

    if visit.planned_action == VisitPlannedAction.none.value:
        raise HTTPException(status_code=HTTPStatus.BAD_REQUEST, detail="Visit has no planned action to resolve")

    if visit.resolved_at is not None:
        return visit

    visit.resolved_at = _utcnow_naive()
    visit.resolved_reason = VisitResolvedReason.manual.value
    await session.commit()
    await session.refresh(visit)
    return visit


async def delete_printer_visit(session: AsyncSession, visit_id: int) -> None:
    visit = await session.scalar(select(PrinterVisit).where(PrinterVisit.id == visit_id))
    if not visit:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="Visit not found")

    printer = await session.scalar(select(Printer).where(Printer.id == visit.printer_id))
    await session.delete(visit)
    await session.flush()
    if printer is not None:
        await _recalculate_printer_last_check(session, printer)
    await session.commit()
