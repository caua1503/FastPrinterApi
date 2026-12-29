import logging
from datetime import date
from http import HTTPStatus
from typing import Optional

import redis.asyncio as redis
from fastapi import HTTPException
from sqlalchemy import case, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.helpers.redis_helper import redis_delete_value, redis_get_value_pydantic, redis_set_value_pydantic
from app.models.department_model import Department
from app.models.history_model import PrinterVisit, StatusHistory
from app.models.printer_model import Printer, Status, generate_qr_token
from app.models.supply_model import Supply
from app.schemas.filter_schema import FilterPrinterDefault, OrderBy, OrderByFieldPrinter
from app.schemas.printer_schema import (
    BrandSuggestionSchema,
    DepartmentIdSchema,
    FullPrinterPublicSchema,
    FullPrinterSchema,
    FullPrinterSchemaDB,
    FullPrinterUpdateSchema,
    ListFullPrinterPublicSchema,
    ModelSuggestionSchema,
    NameSuggestionSchema,
    PrinterConnectionType,
    PrinterPendingVisitSummarySchema,
    PrinterQrTokenSchema,
    PrinterSuggestionsSchema,
    StatusIdSchema,
    SupplyIdSchema,
)
from app.services.visit_service import get_printers_forecast_context, resolve_effective_refill_forecast

logger = logging.getLogger(__name__)

PRINTER_SUGGESTIONS_CACHE_KEY = "printer:suggestions:v1"
PRINTER_SUGGESTIONS_CACHE_TTL_SECONDS = 300
MAX_QR_TOKEN_REGENERATE_ATTEMPTS = 5


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


async def _get_suggestions_cache(redis_client: Optional[redis.Redis] = None) -> Optional[PrinterSuggestionsSchema]:
    try:
        cached = await redis_get_value_pydantic(
            PRINTER_SUGGESTIONS_CACHE_KEY,
            PrinterSuggestionsSchema,
            redis_client=redis_client,
        )
        if isinstance(cached, PrinterSuggestionsSchema):
            return cached
    except Exception:
        logger.warning("Failed to read printer suggestions cache from Redis", exc_info=True)
    return None


async def _set_suggestions_cache(
    suggestions: PrinterSuggestionsSchema,
    redis_client: Optional[redis.Redis] = None,
) -> None:
    try:
        await redis_set_value_pydantic(
            PRINTER_SUGGESTIONS_CACHE_KEY,
            suggestions,
            redis_client=redis_client,
            ex=PRINTER_SUGGESTIONS_CACHE_TTL_SECONDS,
        )
    except Exception:
        logger.warning("Failed to write printer suggestions cache to Redis", exc_info=True)


async def _invalidate_suggestions_cache(redis_client: Optional[redis.Redis] = None) -> None:
    try:
        await redis_delete_value(PRINTER_SUGGESTIONS_CACHE_KEY, redis_client=redis_client)
    except Exception:
        logger.warning("Failed to invalidate printer suggestions cache in Redis", exc_info=True)


async def _resolve_canonical_brand(session: AsyncSession, brand: str, exclude_id: Optional[int] = None) -> str:
    stmt = select(Printer.brand).where(func.lower(Printer.brand) == func.lower(brand))
    if exclude_id is not None:
        stmt = stmt.where(Printer.id != exclude_id)
    existing = await session.scalar(stmt.order_by(Printer.id.asc()).limit(1))
    return existing if existing is not None else brand


async def _resolve_canonical_model(
    session: AsyncSession,
    model: str,
    brand: str,
    exclude_id: Optional[int] = None,
) -> str:
    stmt = select(Printer.model).where(func.lower(Printer.model) == func.lower(model))
    if exclude_id is not None:
        stmt = stmt.where(Printer.id != exclude_id)
    existing = await session.scalar(
        stmt.order_by(case((func.lower(Printer.brand) == func.lower(brand), 0), else_=1), Printer.id.asc()).limit(1)
    )
    return existing if existing is not None else model


async def get_printer_suggestions(
    session: AsyncSession,
    redis_client: Optional[redis.Redis] = None,
) -> PrinterSuggestionsSchema:
    cached = await _get_suggestions_cache(redis_client=redis_client)
    if cached is not None:
        return cached

    brand_count = func.count(Printer.id).label("count")
    brands_rows = (
        await session.execute(
            select(Printer.brand, brand_count)
            .group_by(Printer.brand)
            .order_by(brand_count.desc(), func.lower(Printer.brand).asc())
        )
    ).all()

    model_count = func.count(Printer.id).label("count")
    models_rows = (
        await session.execute(
            select(Printer.model, Printer.brand, model_count)
            .group_by(Printer.brand, Printer.model)
            .order_by(model_count.desc(), func.lower(Printer.model).asc(), func.lower(Printer.brand).asc())
        )
    ).all()

    names_rows = (
        await session.execute(
            select(Printer.name, Printer.brand, Printer.model).order_by(
                func.lower(Printer.name).asc(), Printer.id.asc()
            )
        )
    ).all()

    suggestions = PrinterSuggestionsSchema(
        brands=[BrandSuggestionSchema(value=row.brand, count=row.count) for row in brands_rows],
        models=[ModelSuggestionSchema(value=row.model, brand=row.brand, count=row.count) for row in models_rows],
        names=[NameSuggestionSchema(value=row.name, brand=row.brand, model=row.model) for row in names_rows],
    )
    await _set_suggestions_cache(suggestions, redis_client=redis_client)
    return suggestions


def _validate_effective_connection(connection_type: str, ip: str | None, host_name: str | None) -> None:
    if connection_type == PrinterConnectionType.network.value and not ip:
        raise HTTPException(
            status_code=HTTPStatus.UNPROCESSABLE_ENTITY,
            detail="IP is required for network printers",
        )
    if connection_type == PrinterConnectionType.shared.value and not (ip or host_name):
        raise HTTPException(
            status_code=HTTPStatus.UNPROCESSABLE_ENTITY,
            detail="IP or host_name is required for shared printers",
        )


async def _validate_printer_fks(
    session: AsyncSession,
    *,
    department_id: int | None = None,
    status_id: int | None = None,
    supply_id: int | None = None,
) -> None:
    checks = (
        (department_id, Department, "Department not found"),
        (status_id, Status, "Status not found"),
        (supply_id, Supply, "Supply not found"),
    )
    for fk_id, model, detail in checks:
        if fk_id is not None:
            exists = await session.scalar(select(model.id).where(model.id == fk_id))
            if not exists:
                raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail=detail)


async def create_printer(
    session: AsyncSession,
    printer: FullPrinterSchema,
    redis_client: Optional[redis.Redis] = None,
):
    if printer.connection_type == PrinterConnectionType.network and printer.ip is not None:
        existing_printer = await session.scalar(
            select(Printer).where(
                Printer.connection_type == PrinterConnectionType.network.value,
                Printer.ip == printer.ip,
            )
        )

        if existing_printer:
            raise HTTPException(
                status_code=HTTPStatus.BAD_REQUEST,
                detail="IP already exists",
            )

    await _validate_printer_fks(
        session,
        department_id=printer.department_id,
        status_id=printer.status_id,
        supply_id=printer.supply_id,
    )

    canonical_brand = await _resolve_canonical_brand(session, printer.brand)
    canonical_model = await _resolve_canonical_model(session, printer.model, canonical_brand)

    db_printer = Printer(
        supply_id=printer.supply_id,
        status_id=printer.status_id,
        name=printer.name,
        brand=canonical_brand,
        model=canonical_model,
        connection_type=printer.connection_type.value,
        ip=printer.ip,
        host_name=printer.host_name,
        department_id=printer.department_id,
        description=printer.description,
        forecast=printer.forecast,
        last_refill=printer.last_refill,
        last_maintenance=printer.last_maintenance,
        last_check=printer.last_check,
    )

    session.add(db_printer)
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status_code=HTTPStatus.CONFLICT, detail="Printer integrity error") from exc
    await _invalidate_suggestions_cache(redis_client=redis_client)
    await session.refresh(db_printer)

    return FullPrinterSchemaDB.model_validate(db_printer)


def _build_printer_public_schema(
    printer: Printer,
    open_visit: Optional[PrinterVisit],
    system_next_refill: Optional[date],
    refill_count: int,
) -> FullPrinterPublicSchema:
    effective_next_refill, forecast_source, is_reliable = resolve_effective_refill_forecast(
        printer.forecast,
        system_next_refill,
        refill_count,
        open_visit,
    )
    pending_visit_summary = None
    if open_visit is not None and open_visit.next_action_date is not None:
        pending_visit_summary = PrinterPendingVisitSummarySchema(
            id=open_visit.id,
            visit_date=open_visit.visit_date,
            supply_level=open_visit.supply_level,
            planned_action=open_visit.planned_action,
            next_action_date=open_visit.next_action_date,
        )

    return FullPrinterPublicSchema(
        id=printer.id,
        supply_id=SupplyIdSchema(id=printer.supply.id, name=printer.supply.name),  # type: ignore
        status_id=StatusIdSchema(id=printer.status.id, name=printer.status.status),  # type: ignore
        department_id=DepartmentIdSchema(id=printer.department.id, name=printer.department.name),  # type: ignore
        name=printer.name,
        brand=printer.brand,
        model=printer.model,
        connection_type=printer.connection_type,
        ip=printer.ip,
        host_name=printer.host_name,
        qr_token=printer.qr_token,
        description=printer.description,
        forecast=printer.forecast,
        last_refill=printer.last_refill,
        last_maintenance=printer.last_maintenance,
        last_check=printer.last_check,
        pending_visit=pending_visit_summary,
        effective_next_refill=effective_next_refill,
        forecast_source=forecast_source,
        is_forecast_reliable=is_reliable,
    )


async def get_printers(session: AsyncSession, filters: FilterPrinterDefault):
    query = select(Printer)

    if filters.status_id:
        query = query.filter(Printer.status_id == filters.status_id)
    if filters.supply_id:
        query = query.filter(Printer.supply_id == filters.supply_id)
    if filters.department_id:
        query = query.filter(Printer.department_id == filters.department_id)
    if filters.brand and filters.brand.strip():
        brand_pattern = f"%{_escape_like(filters.brand.strip())}%"
        query = query.filter(Printer.brand.ilike(brand_pattern, escape="\\"))
    if filters.model and filters.model.strip():
        model_pattern = f"%{_escape_like(filters.model.strip())}%"
        query = query.filter(Printer.model.ilike(model_pattern, escape="\\"))
    if filters.search and filters.search.strip():
        search_pattern = f"%{_escape_like(filters.search.strip())}%"
        query = query.filter(
            or_(
                Printer.name.ilike(search_pattern, escape="\\"),
                Printer.brand.ilike(search_pattern, escape="\\"),
                Printer.model.ilike(search_pattern, escape="\\"),
                func.coalesce(Printer.ip, "").ilike(search_pattern, escape="\\"),
                func.coalesce(Printer.host_name, "").ilike(search_pattern, escape="\\"),
            )
        )

    total = await session.scalar(select(func.count()).select_from(query.subquery()))
    if not total:
        return ListFullPrinterPublicSchema(total=0, count=0, printers=[])

    if filters.order_by_field:
        order_by_mapping = {
            OrderByFieldPrinter.created_at: Printer.created_at,
            OrderByFieldPrinter.forecast: Printer.forecast,
            OrderByFieldPrinter.last_refill: Printer.last_refill,
            OrderByFieldPrinter.last_maintenance: Printer.last_maintenance,
            OrderByFieldPrinter.last_check: Printer.last_check,
        }
        column = order_by_mapping[filters.order_by_field]
        query = query.order_by(column.desc() if filters.order_by == OrderBy.desc else column.asc())
    else:
        query = query.order_by(
            Printer.created_at.desc() if filters.order_by == OrderBy.desc else Printer.created_at.asc()
        )

    query = (
        query.options(
            selectinload(Printer.supply),
            selectinload(Printer.status),
            selectinload(Printer.department),
        )
        .limit(filters.limit)
        .offset(filters.offset)
    )

    printers = (await session.scalars(query)).all()
    open_visits, system_forecasts, refill_counts = await get_printers_forecast_context(
        session, [printer.id for printer in printers]
    )

    printers_public = [
        _build_printer_public_schema(
            printer,
            open_visits.get(printer.id),
            system_forecasts.get(printer.id),
            refill_counts.get(printer.id, 0),
        )
        for printer in printers
    ]

    return ListFullPrinterPublicSchema(total=total, count=len(printers), printers=printers_public)  # type: ignore


async def get_printer_id(session: AsyncSession, id: int):
    query = (
        select(Printer)
        .where(Printer.id == id)
        .options(
            selectinload(Printer.supply),
            selectinload(Printer.status),
            selectinload(Printer.department),
        )
    )
    printer = await session.scalar(query)

    if not printer:
        raise HTTPException(
            status_code=HTTPStatus.NOT_FOUND,
            detail="printer not found",
        )

    open_visits, system_forecasts, refill_counts = await get_printers_forecast_context(session, [printer.id])
    return _build_printer_public_schema(
        printer,
        open_visits.get(printer.id),
        system_forecasts.get(printer.id),
        refill_counts.get(printer.id, 0),
    )


async def get_printer_by_qr_token(session: AsyncSession, qr_token: str) -> FullPrinterPublicSchema:
    query = (
        select(Printer)
        .where(Printer.qr_token == qr_token)
        .options(
            selectinload(Printer.supply),
            selectinload(Printer.status),
            selectinload(Printer.department),
        )
    )
    printer = await session.scalar(query)

    if not printer:
        raise HTTPException(
            status_code=HTTPStatus.NOT_FOUND,
            detail="printer not found",
        )

    open_visits, system_forecasts, refill_counts = await get_printers_forecast_context(session, [printer.id])
    return _build_printer_public_schema(
        printer,
        open_visits.get(printer.id),
        system_forecasts.get(printer.id),
        refill_counts.get(printer.id, 0),
    )


async def regenerate_printer_qr_token(session: AsyncSession, id: int) -> PrinterQrTokenSchema:
    printer = await session.scalar(select(Printer).where(Printer.id == id))

    if not printer:
        raise HTTPException(
            status_code=HTTPStatus.NOT_FOUND,
            detail="printer not found",
        )

    previous_token = printer.qr_token
    for _ in range(MAX_QR_TOKEN_REGENERATE_ATTEMPTS):
        new_token = generate_qr_token()
        while new_token == previous_token:
            new_token = generate_qr_token()
        printer.qr_token = new_token
        try:
            await session.commit()
            await session.refresh(printer)
            return PrinterQrTokenSchema(id=printer.id, qr_token=printer.qr_token)
        except IntegrityError:
            await session.rollback()
            printer = await session.scalar(select(Printer).where(Printer.id == id))
            if not printer:
                raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="printer not found") from None

    raise HTTPException(status_code=HTTPStatus.CONFLICT, detail="Could not generate a unique QR token")


async def delete_printer(session: AsyncSession, id: int, redis_client: Optional[redis.Redis] = None):
    printer = await session.scalar(select(Printer).where(Printer.id == id))

    if not printer:
        raise HTTPException(
            status_code=HTTPStatus.NOT_FOUND,
            detail="printer not found",
        )

    try:
        await session.delete(printer)
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(
            status_code=HTTPStatus.CONFLICT,
            detail="Printer has linked history records and cannot be deleted",
        ) from exc
    await _invalidate_suggestions_cache(redis_client=redis_client)


async def update_printer(
    session: AsyncSession,
    id: int,
    printer: FullPrinterUpdateSchema,
    redis_client: Optional[redis.Redis] = None,
):
    existing_printer = await session.scalar(select(Printer).where(Printer.id == id))

    if not existing_printer:
        raise HTTPException(
            status_code=HTTPStatus.NOT_FOUND,
            detail="printer not found",
        )

    effective_connection_type = (
        printer.connection_type.value if printer.connection_type is not None else existing_printer.connection_type
    )
    effective_ip = printer.ip if "ip" in printer.model_fields_set else existing_printer.ip
    effective_host_name = printer.host_name if "host_name" in printer.model_fields_set else existing_printer.host_name

    _validate_effective_connection(effective_connection_type, effective_ip, effective_host_name)

    needs_ip_check = (
        effective_connection_type == PrinterConnectionType.network.value
        and effective_ip is not None
        and (
            existing_printer.connection_type != PrinterConnectionType.network.value
            or existing_printer.ip != effective_ip
        )
    )
    if needs_ip_check:
        existing_ip_printer = await session.scalar(
            select(Printer).where(
                Printer.connection_type == PrinterConnectionType.network.value,
                Printer.ip == effective_ip,
                Printer.id != id,
            )
        )

        if existing_ip_printer:
            raise HTTPException(
                status_code=HTTPStatus.BAD_REQUEST,
                detail="The IP is already in use",
            )

    await _validate_printer_fks(
        session,
        department_id=printer.department_id,
        status_id=printer.status_id,
        supply_id=printer.supply_id,
    )

    effective_brand = existing_printer.brand
    if printer.brand is not None:
        effective_brand = await _resolve_canonical_brand(session, printer.brand, exclude_id=id)

    effective_model = existing_printer.model
    if printer.model is not None:
        effective_model = await _resolve_canonical_model(session, printer.model, effective_brand, exclude_id=id)

    existing_printer.name = printer.name if printer.name else existing_printer.name
    existing_printer.model = effective_model
    existing_printer.connection_type = effective_connection_type
    existing_printer.ip = effective_ip
    existing_printer.host_name = effective_host_name
    existing_printer.brand = effective_brand
    existing_printer.department_id = printer.department_id if printer.department_id else existing_printer.department_id
    if "description" in printer.model_fields_set:
        existing_printer.description = printer.description
    existing_printer.forecast = (
        printer.forecast if "forecast" in printer.model_fields_set else existing_printer.forecast
    )
    existing_printer.last_refill = printer.last_refill if printer.last_refill else existing_printer.last_refill
    existing_printer.last_maintenance = (
        printer.last_maintenance if printer.last_maintenance else existing_printer.last_maintenance
    )
    existing_printer.last_check = printer.last_check if printer.last_check else existing_printer.last_check
    previous_status_id = existing_printer.status_id
    effective_status_id = printer.status_id if printer.status_id else existing_printer.status_id
    existing_printer.status_id = effective_status_id
    existing_printer.supply_id = printer.supply_id if printer.supply_id else existing_printer.supply_id

    if effective_status_id != previous_status_id:
        session.add(
            StatusHistory(
                printer_id=existing_printer.id,
                status_id=effective_status_id,
                date=date.today(),
                description=None,
            )
        )

    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status_code=HTTPStatus.CONFLICT, detail="Printer integrity error") from exc
    await _invalidate_suggestions_cache(redis_client=redis_client)
    await session.refresh(existing_printer)
    result_schema = FullPrinterSchemaDB.model_validate(existing_printer)

    return result_schema
