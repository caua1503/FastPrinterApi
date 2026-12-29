import asyncio
from datetime import date

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config.config import get_config
from app.helpers.maintenance_helper import (
    calculate_next_recharge,
    calculate_recharge_percentage,
    calculate_trash_cleaning_next_time,
    calculate_trash_cleaning_percentage,
)
from app.models.department_model import Department
from app.models.history_model import AlertHistory, MaintenanceInfoHistory, PrinterTrashHistory, RefillHistory
from app.models.maintenance_model import PrinterMaintenanceInfo
from app.models.printer_model import Printer
from app.schemas.filter_schema import FilterBase
from app.schemas.history_schema import AlertHistorySchema
from app.schemas.maintenance_schema import (
    ListPrinterMaintenanceInfoSchema,
    MaintenanceBatchUpdateSchema,
    PrinterMaintenanceForecastSchema,
    PrinterMaintenanceInfoSchemaDB,
)
from app.schemas.printer_schema import DepartmentIdSchema

config = get_config()

TRASH_ALERT_THRESHOLD = 90

# shortcut: in-process lock only; use Postgres advisory lock if scaling to multi-worker.
_maintenance_batch_lock = asyncio.Lock()


async def create_history_alert_core(history: AlertHistorySchema, session: AsyncSession) -> AlertHistorySchema:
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


async def extract_dates_recharge(
    printer_id: int, session: AsyncSession, filters: FilterBase | None = None
) -> list[date]:
    del filters
    query = select(RefillHistory.date).where(RefillHistory.printer_id == printer_id).order_by(RefillHistory.date.desc())
    return list((await session.scalars(query)).all())


async def extract_trash_dates(printer_id: int, session: AsyncSession, filters: FilterBase | None = None) -> list[date]:
    del filters
    query = (
        select(PrinterTrashHistory.date)
        .where(PrinterTrashHistory.printer_id == printer_id)
        .order_by(PrinterTrashHistory.date.desc())
    )
    return list((await session.scalars(query)).all())


async def _compute_printer_forecast(
    printer_id: int, session: AsyncSession, filters: FilterBase | None = None
) -> tuple[PrinterMaintenanceForecastSchema, list[date]]:
    datas_recarga = await extract_dates_recharge(printer_id, session, filters)
    trash_datas = await extract_trash_dates(printer_id, session, filters)

    next_recharge_date = calculate_next_recharge(datas_recarga, "media") if datas_recarga else None
    percentage = calculate_recharge_percentage(datas_recarga) if datas_recarga else 0.0
    trash_cleaning_next_time_date = calculate_trash_cleaning_next_time(trash_datas)
    trash_cleaning_percentage_value = calculate_trash_cleaning_percentage(trash_datas)

    forecast = PrinterMaintenanceForecastSchema(
        id=printer_id,
        next_recharge=next_recharge_date,
        percentage=percentage,
        trash_cleaning_next_time=trash_cleaning_next_time_date,
        trash_cleaning_percentage=trash_cleaning_percentage_value,
    )
    return forecast, trash_datas


async def get_all_printers_maintenance_info(
    session: AsyncSession, filters: FilterBase | None = None
) -> MaintenanceBatchUpdateSchema:
    """Atualiza as informações de manutenção para todas as impressoras em uma única transação."""
    async with _maintenance_batch_lock:
        try:
            batch_size = config.PRINTER_MAINTENANCE_BATCH_SIZE
            objects_to_add = []
            today = date.today()
            printer_ids = (await session.scalars(select(Printer.id).order_by(Printer.id.asc()))).all()

            for printer_id in printer_ids:
                forecast, trash_datas = await _compute_printer_forecast(printer_id, session, filters)

                if forecast.trash_cleaning_percentage >= TRASH_ALERT_THRESHOLD:
                    reference_date = max(trash_datas) if trash_datas else today
                    existing_alert = await session.scalar(
                        select(AlertHistory.id).where(
                            AlertHistory.printer_id == printer_id,
                            AlertHistory.alert_type == "limpeza_urgente",
                            AlertHistory.date >= reference_date,
                        )
                    )
                    if not existing_alert:
                        alert_description = (
                            f"A limpeza da lixeira é urgente, percentual: {forecast.trash_cleaning_percentage}%"
                        )
                        objects_to_add.append(
                            AlertHistory(
                                printer_id=printer_id,
                                date=today,
                                alert_type="limpeza_urgente",
                                description=alert_description,
                            )
                        )

                exist_maintenance_info = await session.scalar(
                    select(PrinterMaintenanceInfo).where(PrinterMaintenanceInfo.printer_id == printer_id)
                )

                objects_to_add.append(
                    MaintenanceInfoHistory(
                        printer_id=printer_id,
                        refill_percentage=forecast.percentage,
                        cleaning_percentage=forecast.trash_cleaning_percentage,
                    )
                )

                if exist_maintenance_info:
                    exist_maintenance_info.next_refill = forecast.next_recharge
                    exist_maintenance_info.refill_percentage = forecast.percentage
                    exist_maintenance_info.cleaning_percentage = forecast.trash_cleaning_percentage
                    exist_maintenance_info.next_cleaning = forecast.trash_cleaning_next_time
                    exist_maintenance_info.last_update = today
                else:
                    objects_to_add.append(
                        PrinterMaintenanceInfo(
                            printer_id=printer_id,
                            last_update=today,
                            refill_percentage=forecast.percentage,
                            cleaning_percentage=forecast.trash_cleaning_percentage,
                            next_refill=forecast.next_recharge,
                            next_cleaning=forecast.trash_cleaning_next_time,
                        )
                    )

                if len(objects_to_add) >= batch_size:
                    session.add_all(objects_to_add)
                    await session.flush()
                    objects_to_add.clear()

            if objects_to_add:
                session.add_all(objects_to_add)

            await session.commit()
            return MaintenanceBatchUpdateSchema(updated=len(printer_ids))

        except Exception:
            await session.rollback()
            raise


def _apply_forecast_to_info(
    info: PrinterMaintenanceInfo,
    forecast: PrinterMaintenanceForecastSchema,
    today: date,
) -> None:
    info.last_update = today
    info.next_refill = forecast.next_recharge
    info.refill_percentage = forecast.percentage
    info.next_cleaning = forecast.trash_cleaning_next_time
    info.cleaning_percentage = forecast.trash_cleaning_percentage


async def refresh_printer_maintenance_info(
    printer_id: int,
    session: AsyncSession,
    *,
    commit: bool = False,
) -> PrinterMaintenanceForecastSchema:
    forecast, _ = await _compute_printer_forecast(printer_id, session)
    today = date.today()
    existing_info = await session.scalar(
        select(PrinterMaintenanceInfo).where(PrinterMaintenanceInfo.printer_id == printer_id)
    )

    if existing_info:
        _apply_forecast_to_info(existing_info, forecast, today)
    else:
        novo_info = PrinterMaintenanceInfo(
            printer_id=printer_id,
            last_update=today,
            next_refill=forecast.next_recharge,
            refill_percentage=forecast.percentage,
            next_cleaning=forecast.trash_cleaning_next_time,
            cleaning_percentage=forecast.trash_cleaning_percentage,
        )
        try:
            async with session.begin_nested():
                session.add(novo_info)
                await session.flush()
        except IntegrityError:
            existing_info = await session.scalar(
                select(PrinterMaintenanceInfo).where(PrinterMaintenanceInfo.printer_id == printer_id)
            )
            if existing_info:
                _apply_forecast_to_info(existing_info, forecast, today)

    if commit:
        await session.commit()
    return forecast


async def get_printer_maintenance_info(
    printer_id: int, session: AsyncSession, filters: FilterBase | None = None
) -> PrinterMaintenanceForecastSchema:
    """Retorna a previsão de manutenção da impressora."""
    printer_exists = await session.scalar(select(Printer.id).where(Printer.id == printer_id))
    if not printer_exists:
        raise HTTPException(status_code=404, detail="Impressora não encontrada")

    forecast, _ = await _compute_printer_forecast(printer_id, session, filters)
    return forecast


async def get_printer_maintenance_info_service(
    printer_id: int, session: AsyncSession, filters: FilterBase | None = None
) -> PrinterMaintenanceForecastSchema:
    printer_exists = await session.scalar(select(Printer.id).where(Printer.id == printer_id))
    if not printer_exists:
        raise HTTPException(status_code=404, detail="Impressora não encontrada")

    info_manutencao = await session.scalar(
        select(PrinterMaintenanceInfo).where(PrinterMaintenanceInfo.printer_id == printer_id)
    )
    hoje = date.today()

    if info_manutencao:
        if info_manutencao.last_update != hoje:
            forecast, _ = await _compute_printer_forecast(printer_id, session, filters)
            info_manutencao.last_update = hoje
            info_manutencao.next_refill = forecast.next_recharge
            info_manutencao.refill_percentage = forecast.percentage
            info_manutencao.next_cleaning = forecast.trash_cleaning_next_time
            info_manutencao.cleaning_percentage = forecast.trash_cleaning_percentage
            await session.commit()
        return PrinterMaintenanceForecastSchema(
            id=printer_id,
            next_recharge=info_manutencao.next_refill,
            percentage=info_manutencao.refill_percentage,
            trash_cleaning_next_time=info_manutencao.next_cleaning,
            trash_cleaning_percentage=info_manutencao.cleaning_percentage,
        )

    forecast, _ = await _compute_printer_forecast(printer_id, session, filters)
    novo_info = PrinterMaintenanceInfo(
        printer_id=printer_id,
        last_update=hoje,
        next_refill=forecast.next_recharge,
        refill_percentage=forecast.percentage,
        next_cleaning=forecast.trash_cleaning_next_time,
        cleaning_percentage=forecast.trash_cleaning_percentage,
    )
    session.add(novo_info)
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        existing = await session.scalar(
            select(PrinterMaintenanceInfo).where(PrinterMaintenanceInfo.printer_id == printer_id)
        )
        if existing:
            return PrinterMaintenanceForecastSchema(
                id=printer_id,
                next_recharge=existing.next_refill,
                percentage=existing.refill_percentage,
                trash_cleaning_next_time=existing.next_cleaning,
                trash_cleaning_percentage=existing.cleaning_percentage,
            )
    return forecast


async def list_printers_maintenance_info(
    session: AsyncSession, filters: FilterBase
) -> ListPrinterMaintenanceInfoSchema:
    count_query = (
        select(func.count())
        .select_from(PrinterMaintenanceInfo)
        .join(Printer, PrinterMaintenanceInfo.printer_id == Printer.id)
        .join(Department, Printer.department_id == Department.id)
    )
    total = await session.scalar(count_query) or 0

    if not total:
        return ListPrinterMaintenanceInfoSchema(total=0, count=0, list=[])

    query = (
        select(
            PrinterMaintenanceInfo,
            Department.id.label("dept_id"),
            Department.name.label("dept_name"),
        )
        .join(Printer, PrinterMaintenanceInfo.printer_id == Printer.id)
        .join(Department, Printer.department_id == Department.id)
        .order_by(PrinterMaintenanceInfo.id.asc())
        .limit(filters.limit)
        .offset(filters.offset)
    )

    rows = (await session.execute(query)).all()

    items = [
        PrinterMaintenanceInfoSchemaDB(
            id=info.id,
            printer_id=info.printer_id,
            department_id=DepartmentIdSchema(id=dept_id, name=dept_name),
            last_update=info.last_update,
            next_refill=info.next_refill,
            next_cleaning=info.next_cleaning,
            refill_percentage=info.refill_percentage,
            cleaning_percentage=info.cleaning_percentage,
        )
        for info, dept_id, dept_name in rows
    ]

    return ListPrinterMaintenanceInfoSchema(total=total, count=len(items), list=items)
