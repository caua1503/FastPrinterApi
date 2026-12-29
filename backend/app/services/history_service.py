from http import HTTPStatus

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.history_model import (
    AlertHistory,
    MaintenanceHistory,
    PrinterTrashHistory,
    RefillHistory,
    StatusHistory,
)
from app.models.printer_model import Printer
from app.models.supply_model import Supply
from app.schemas.filter_schema import FilterPrinterHistory, OrderBy
from app.schemas.history_schema import (
    AlertHistorySchema,
    ListAlertHistorySchema,
    ListMaintenanceHistorySchema,
    ListPrinterTrashHistorySchema,
    ListRefillHistorySchema,
    ListStatusHistorySchema,
    MaintenanceHistorySchema,
    PrinterTrashHistorySchema,
    RefillHistorySchema,
    StatusHistorySchema,
    VisitPlannedAction,
    VisitResolvedReason,
)
from app.services.maintenance_service import refresh_printer_maintenance_info
from app.services.visit_service import close_open_visits_for_printer


async def _get_printer_or_404(printer_id: int, session: AsyncSession) -> Printer:
    printer = await session.scalar(select(Printer).where(Printer.id == printer_id))
    if not printer:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="Printer not found")
    return printer


async def _recalc_last_refill(printer_id: int, session: AsyncSession) -> None:
    printer = await session.scalar(select(Printer).where(Printer.id == printer_id))
    if not printer:
        return
    printer.last_refill = await session.scalar(
        select(func.max(RefillHistory.date)).where(RefillHistory.printer_id == printer_id)
    )


async def _recalc_last_maintenance(printer_id: int, session: AsyncSession) -> None:
    printer = await session.scalar(select(Printer).where(Printer.id == printer_id))
    if not printer:
        return
    printer.last_maintenance = await session.scalar(
        select(func.max(MaintenanceHistory.date)).where(MaintenanceHistory.printer_id == printer_id)
    )


"""

ROTA DE HISTORICO DE RECARGA

"""


async def create_history_recharge(history: RefillHistorySchema, session: AsyncSession):
    exist_printer = await _get_printer_or_404(history.printer_id, session)

    exist_supply = await session.scalar(select(Supply).where(Supply.id == history.supply_id))

    if not exist_supply:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="Supply not found")

    history_db = RefillHistory(
        printer_id=history.printer_id,
        date=history.date,
        event_type=history.event_type,
        supply_id=history.supply_id,
        description=history.description,
    )

    session.add(history_db)
    await close_open_visits_for_printer(
        session,
        exist_printer.id,
        (VisitPlannedAction.recheck.value, VisitPlannedAction.refill.value),
        VisitResolvedReason.refill.value,
        event_date=history.date,
    )
    if exist_printer.forecast is not None and exist_printer.forecast <= history.date:
        exist_printer.forecast = None
    await session.flush()
    await _recalc_last_refill(exist_printer.id, session)
    await refresh_printer_maintenance_info(exist_printer.id, session)
    await session.commit()
    await session.refresh(history_db)
    return history_db


async def get_history_recharge(session: AsyncSession, filters: FilterPrinterHistory):
    query = select(RefillHistory)

    if filters.printer_id:
        query = query.filter(RefillHistory.printer_id == filters.printer_id)

    if filters.time_start:
        query = query.filter(RefillHistory.date >= filters.time_start)

    if filters.time_end:
        query = query.filter(RefillHistory.date <= filters.time_end)

    total = await session.scalar(select(func.count()).select_from(query.subquery()))
    if not total:
        return ListRefillHistorySchema(total=0, count=0, historys=[])

    if filters.order_by:
        query = query.order_by(
            RefillHistory.date.desc() if filters.order_by == OrderBy.desc else RefillHistory.date.asc()
        )

    historys = (await session.scalars(query.limit(filters.limit).offset(filters.offset))).all()

    return ListRefillHistorySchema(total=total, count=len(historys), historys=historys)  # type: ignore


async def get_history_recharge_id(id: int, session: AsyncSession):
    history = await session.scalar(select(RefillHistory).where(RefillHistory.id == id))
    if not history:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="History not found")
    return history


async def update_history_recharge(id: int, history: RefillHistorySchema, session: AsyncSession):
    history_db = await session.scalar(select(RefillHistory).where(RefillHistory.id == id))

    if not history_db:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="History not found")

    previous_printer_id = history_db.printer_id
    if history.printer_id != previous_printer_id:
        await _get_printer_or_404(history.printer_id, session)

    if history.supply_id != history_db.supply_id:
        exist_supply = await session.scalar(select(Supply).where(Supply.id == history.supply_id))
        if not exist_supply:
            raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="Supply not found")

    history_db.printer_id = history.printer_id
    history_db.date = history.date
    history_db.event_type = history.event_type
    history_db.supply_id = history.supply_id
    history_db.description = history.description

    await session.flush()
    for pid in sorted({previous_printer_id, history_db.printer_id}):
        await _recalc_last_refill(pid, session)
        await refresh_printer_maintenance_info(pid, session)

    await session.commit()
    await session.refresh(history_db)
    return history_db


async def delete_history_recharge(id: int, session: AsyncSession):
    history_db = await session.scalar(select(RefillHistory).where(RefillHistory.id == id))

    if not history_db:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="History not found")

    printer_id = history_db.printer_id
    await session.delete(history_db)
    await session.flush()
    await _recalc_last_refill(printer_id, session)
    await refresh_printer_maintenance_info(printer_id, session)
    await session.commit()


"""
ROTA DE HISTORICO DE MANUTENÇÃO
"""


async def create_history_maintenance(history: MaintenanceHistorySchema, session: AsyncSession):
    exist_printer = await _get_printer_or_404(history.printer_id, session)

    history_db = MaintenanceHistory(
        printer_id=history.printer_id,
        date=history.date,
        event_type=history.event_type,
        description=history.description,
    )

    session.add(history_db)
    await close_open_visits_for_printer(
        session,
        exist_printer.id,
        (VisitPlannedAction.recheck.value, VisitPlannedAction.maintenance.value),
        VisitResolvedReason.maintenance.value,
        event_date=history.date,
    )
    await session.flush()
    await _recalc_last_maintenance(exist_printer.id, session)
    await session.commit()
    await session.refresh(history_db)
    return history_db


async def get_history_maintenance(session: AsyncSession, filters: FilterPrinterHistory):
    query = select(MaintenanceHistory)

    if filters.printer_id:
        query = query.filter(MaintenanceHistory.printer_id == filters.printer_id)

    if filters.time_start:
        query = query.filter(MaintenanceHistory.date >= filters.time_start)

    if filters.time_end:
        query = query.filter(MaintenanceHistory.date <= filters.time_end)

    total = await session.scalar(select(func.count()).select_from(query.subquery()))
    if not total:
        return ListMaintenanceHistorySchema(total=0, count=0, historys=[])

    if filters.order_by:
        query = query.order_by(
            MaintenanceHistory.date.desc() if filters.order_by == OrderBy.desc else MaintenanceHistory.date.asc()
        )

    historys = (await session.scalars(query.limit(filters.limit).offset(filters.offset))).all()

    return ListMaintenanceHistorySchema(total=total, count=len(historys), historys=historys)  # type: ignore


async def get_history_maintenance_id(id: int, session: AsyncSession):
    history = await session.scalar(select(MaintenanceHistory).where(MaintenanceHistory.id == id))
    if not history:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="History not found")
    return history


async def update_history_maintenance(id: int, history: MaintenanceHistorySchema, session: AsyncSession):
    history_db = await session.scalar(select(MaintenanceHistory).where(MaintenanceHistory.id == id))

    if not history_db:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="History not found")

    previous_printer_id = history_db.printer_id
    if history.printer_id != previous_printer_id:
        await _get_printer_or_404(history.printer_id, session)

    history_db.printer_id = history.printer_id
    history_db.date = history.date
    history_db.event_type = history.event_type
    history_db.description = history.description

    await session.flush()
    for pid in sorted({previous_printer_id, history_db.printer_id}):
        await _recalc_last_maintenance(pid, session)

    await session.commit()
    await session.refresh(history_db)
    return history_db


async def delete_history_maintenance(id: int, session: AsyncSession):
    history_db = await session.scalar(select(MaintenanceHistory).where(MaintenanceHistory.id == id))

    if not history_db:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="History not found")

    printer_id = history_db.printer_id
    await session.delete(history_db)
    await session.flush()
    await _recalc_last_maintenance(printer_id, session)
    await session.commit()

    return True


"""
ROTA DE HISTORICO DE LIMPEZA DE LIXEIRA
"""


async def create_history_trash(history: PrinterTrashHistorySchema, session: AsyncSession):
    exist_printer = await _get_printer_or_404(history.printer_id, session)

    history_db = PrinterTrashHistory(
        printer_id=history.printer_id,
        date=history.date,
        description=history.description,
    )

    session.add(history_db)
    await session.flush()
    await refresh_printer_maintenance_info(exist_printer.id, session)
    await session.commit()
    await session.refresh(history_db)
    return history_db


async def get_history_trash(session: AsyncSession, filters: FilterPrinterHistory):
    query = select(PrinterTrashHistory)

    if filters.printer_id:
        query = query.filter(PrinterTrashHistory.printer_id == filters.printer_id)

    if filters.time_start:
        query = query.filter(PrinterTrashHistory.date >= filters.time_start)

    if filters.time_end:
        query = query.filter(PrinterTrashHistory.date <= filters.time_end)

    total = await session.scalar(select(func.count()).select_from(query.subquery()))
    if not total:
        return ListPrinterTrashHistorySchema(total=0, count=0, historys=[])

    if filters.order_by:
        query = query.order_by(
            PrinterTrashHistory.date.desc() if filters.order_by == OrderBy.desc else PrinterTrashHistory.date.asc()
        )

    historys = (await session.scalars(query.limit(filters.limit).offset(filters.offset))).all()
    return ListPrinterTrashHistorySchema(total=total, count=len(historys), historys=historys)  # type: ignore


async def update_history_trash(id: int, history: PrinterTrashHistorySchema, session: AsyncSession):
    history_db = await session.scalar(select(PrinterTrashHistory).where(PrinterTrashHistory.id == id))

    if not history_db:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="History not found")

    previous_printer_id = history_db.printer_id
    if history.printer_id != previous_printer_id:
        await _get_printer_or_404(history.printer_id, session)

    history_db.printer_id = history.printer_id
    history_db.date = history.date
    history_db.description = history.description

    await session.flush()
    for pid in sorted({previous_printer_id, history_db.printer_id}):
        await refresh_printer_maintenance_info(pid, session)

    await session.commit()
    await session.refresh(history_db)
    return history_db


async def delete_history_trash(id: int, session: AsyncSession):
    history_db = await session.scalar(select(PrinterTrashHistory).where(PrinterTrashHistory.id == id))

    if not history_db:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="History not found")

    printer_id = history_db.printer_id
    await session.delete(history_db)
    await session.flush()
    await refresh_printer_maintenance_info(printer_id, session)
    await session.commit()

    return True


"""
ROTA DE HISTORICO DE ALERTA
"""


async def create_history_alert(history: AlertHistorySchema, session: AsyncSession) -> AlertHistorySchema:
    history_db = AlertHistory(
        printer_id=history.printer_id,
        date=history.date,
        alert_type=history.alert_type,
        description=history.description,
    )

    session.add(history_db)
    await session.commit()
    await session.refresh(history_db)

    return AlertHistorySchema(
        printer_id=history_db.printer_id,
        date=history_db.date,
        alert_type=history_db.alert_type,
        description=history_db.description,
    )


async def get_history_alerts(session: AsyncSession, filters: FilterPrinterHistory):
    query = select(AlertHistory)

    if filters.printer_id:
        query = query.filter(AlertHistory.printer_id == filters.printer_id)

    if filters.time_start:
        query = query.filter(AlertHistory.date >= filters.time_start)

    if filters.time_end:
        query = query.filter(AlertHistory.date <= filters.time_end)

    total = await session.scalar(select(func.count()).select_from(query.subquery()))
    if not total:
        return ListAlertHistorySchema(total=0, count=0, historys=[])

    if filters.order_by:
        query = query.order_by(
            AlertHistory.date.desc() if filters.order_by == OrderBy.desc else AlertHistory.date.asc()
        )

    historys = (await session.scalars(query.limit(filters.limit).offset(filters.offset))).all()
    return ListAlertHistorySchema(total=total, count=len(historys), historys=historys)  # type: ignore


async def update_history_alert(id: int, history: AlertHistorySchema, session: AsyncSession):
    history_db = await session.scalar(select(AlertHistory).where(AlertHistory.id == id))

    if not history_db:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="History not found")

    history_db.printer_id = history.printer_id
    history_db.date = history.date
    history_db.alert_type = history.alert_type
    history_db.description = history.description

    await session.commit()
    await session.refresh(history_db)
    return history_db


async def delete_history_alert(id: int, session: AsyncSession):
    history_db = await session.scalar(select(AlertHistory).where(AlertHistory.id == id))

    if not history_db:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="History not found")

    await session.delete(history_db)
    await session.commit()

    return True


"""
ROTA DE HISTORICO DE STATUS
"""


async def create_history_status(history: StatusHistorySchema, session: AsyncSession):
    history_db = StatusHistory(
        printer_id=history.printer_id, status_id=history.status_id, date=history.date, description=history.description
    )

    session.add(history_db)
    await session.commit()
    await session.refresh(history_db)
    return history_db


async def get_history_status(session: AsyncSession, filters: FilterPrinterHistory):
    query = select(StatusHistory)

    if filters.printer_id:
        query = query.filter(StatusHistory.printer_id == filters.printer_id)

    if filters.time_start:
        query = query.filter(StatusHistory.date >= filters.time_start)

    if filters.time_end:
        query = query.filter(StatusHistory.date <= filters.time_end)

    total = await session.scalar(select(func.count()).select_from(query.subquery()))
    if not total:
        return ListStatusHistorySchema(total=0, count=0, historys=[])

    if filters.order_by:
        query = query.order_by(
            StatusHistory.date.desc() if filters.order_by == OrderBy.desc else StatusHistory.date.asc()
        )

    historys = (await session.scalars(query.limit(filters.limit).offset(filters.offset))).all()
    return ListStatusHistorySchema(total=total, count=len(historys), historys=historys)  # type: ignore


async def get_history_status_id(id: int, session: AsyncSession):
    history = await session.scalar(select(StatusHistory).where(StatusHistory.id == id))
    if not history:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="History not found")
    return history


async def update_history_status(id: int, history: StatusHistorySchema, session: AsyncSession):
    history_db = await session.scalar(select(StatusHistory).where(StatusHistory.id == id))

    if not history_db:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="History not found")

    history_db.status_id = history.status_id
    history_db.date = history.date
    history_db.description = history.description

    await session.commit()
    await session.refresh(history_db)
    return history_db


async def delete_history_status(id: int, session: AsyncSession):
    history_db = await session.scalar(select(StatusHistory).where(StatusHistory.id == id))

    if not history_db:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="History not found")

    await session.delete(history_db)
    await session.commit()
