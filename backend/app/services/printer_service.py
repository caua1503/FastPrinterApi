from http import HTTPStatus

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.department_model import Department
from app.models.printer_model import Printer, Status
from app.models.supply_model import Supply
from app.schemas.filter_schema import FilterPrinterDefault, OrderBy, OrderByFieldPrinter
from app.schemas.printer_schema import (
    DepartmentIdSchema,
    FullPrinterPublicSchema,
    FullPrinterSchema,
    FullPrinterSchemaDB,
    FullPrinterUpdateSchema,
    ListFullPrinterPublicSchema,
    PrinterConnectionType,
    StatusIdSchema,
    SupplyIdSchema,
)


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


async def create_printer(session: AsyncSession, printer: FullPrinterSchema):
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

    db_printer = Printer(
        supply_id=printer.supply_id,
        status_id=printer.status_id,
        name=printer.name,
        brand=printer.brand,
        model=printer.model,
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
    await session.refresh(db_printer)

    return FullPrinterSchemaDB.model_validate(db_printer)


async def get_printers(session: AsyncSession, filters: FilterPrinterDefault):
    query = select(Printer)

    if filters.status_id:
        query = query.filter(Printer.status_id == filters.status_id)
    if filters.supply_id:
        query = query.filter(Printer.supply_id == filters.supply_id)
    if filters.department_id:
        query = query.filter(Printer.department_id == filters.department_id)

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

    printers_public = [
        FullPrinterPublicSchema(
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
            description=printer.description,
            forecast=printer.forecast,
            last_refill=printer.last_refill,
            last_maintenance=printer.last_maintenance,
            last_check=printer.last_check,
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

    result = FullPrinterPublicSchema(
        supply_id=SupplyIdSchema(id=printer.supply.id, name=printer.supply.name),  # type: ignore
        status_id=StatusIdSchema(id=printer.status.id, name=printer.status.status),  # type: ignore
        department_id=DepartmentIdSchema(id=printer.department.id, name=printer.department.name),  # type: ignore
        id=printer.id,
        name=printer.name,
        brand=printer.brand,
        model=printer.model,
        connection_type=printer.connection_type,
        ip=printer.ip,
        host_name=printer.host_name,
        description=printer.description,
        forecast=printer.forecast,
        last_refill=printer.last_refill,
        last_maintenance=printer.last_maintenance,
        last_check=printer.last_check,
    )

    return result


async def delete_printer(session: AsyncSession, id: int):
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


async def update_printer(session: AsyncSession, id: int, printer: FullPrinterUpdateSchema):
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

    # an update model (FullPrinterUpdateSchema) is used to send only the part that needs to be modified

    existing_printer.name = printer.name if printer.name else existing_printer.name
    existing_printer.model = printer.model if printer.model else existing_printer.model
    existing_printer.connection_type = effective_connection_type
    existing_printer.ip = effective_ip
    existing_printer.host_name = effective_host_name
    existing_printer.brand = printer.brand if printer.brand else existing_printer.brand
    existing_printer.department_id = printer.department_id if printer.department_id else existing_printer.department_id
    if "description" in printer.model_fields_set:
        existing_printer.description = printer.description
    existing_printer.forecast = printer.forecast if printer.forecast else existing_printer.forecast
    existing_printer.last_refill = printer.last_refill if printer.last_refill else existing_printer.last_refill
    existing_printer.last_maintenance = (
        printer.last_maintenance if printer.last_maintenance else existing_printer.last_maintenance
    )
    existing_printer.last_check = printer.last_check if printer.last_check else existing_printer.last_check
    existing_printer.status_id = printer.status_id if printer.status_id else existing_printer.status_id
    existing_printer.supply_id = printer.supply_id if printer.supply_id else existing_printer.supply_id

    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status_code=HTTPStatus.CONFLICT, detail="Printer integrity error") from exc
    await session.refresh(existing_printer)
    result_schema = FullPrinterSchemaDB.model_validate(existing_printer)

    return result_schema
