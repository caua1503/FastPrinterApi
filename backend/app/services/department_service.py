from http import HTTPStatus

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.department_model import Department
from app.models.printer_model import Printer
from app.schemas.department_schema import DepartmentSchema
from app.schemas.filter_schema import FilterBase


async def create_department(session: AsyncSession, department: DepartmentSchema):
    existing_department = await session.scalar(select(Department).where(Department.name == department.name))

    if existing_department:
        raise HTTPException(status_code=HTTPStatus.CONFLICT, detail="Department already exists")

    department_db = Department(name=department.name, description=department.description)

    session.add(department_db)
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(status_code=HTTPStatus.CONFLICT, detail="Department already exists")
    await session.refresh(department_db)

    return department_db


async def get_departments(session: AsyncSession, filters: FilterBase):
    departments = (
        await session.scalars(
            select(Department).options(selectinload(Department.printers)).limit(filters.limit).offset(filters.offset)
        )
    ).all()
    return departments


async def get_department_id(session: AsyncSession, id: int):
    department = await session.scalar(
        select(Department).options(selectinload(Department.printers)).where(Department.id == id)
    )
    if not department:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="Department not found")
    return department


async def update_department(session: AsyncSession, id: int, department: DepartmentSchema):
    existing_department = await session.scalar(
        select(Department).options(selectinload(Department.printers)).where(Department.id == id)
    )
    if not existing_department:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="Department not found")

    if department.name != existing_department.name:
        duplicate = await session.scalar(select(Department).where(Department.name == department.name))
        if duplicate:
            raise HTTPException(status_code=HTTPStatus.CONFLICT, detail="Department already exists")

    existing_department.name = department.name
    existing_department.description = department.description

    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(status_code=HTTPStatus.CONFLICT, detail="Department already exists")
    await session.refresh(existing_department)
    return existing_department


async def delete_department(session: AsyncSession, id: int):
    department = await session.scalar(select(Department).where(Department.id == id))
    if not department:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="Department not found")

    total = await session.scalar(select(func.count(Printer.id)).where(Printer.department_id == id))
    if total:
        raise HTTPException(status_code=HTTPStatus.BAD_REQUEST, detail=f"Department has printers ({total})")

    await session.delete(department)
    await session.commit()
    return department
