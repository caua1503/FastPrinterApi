import inspect
import logging
from http import HTTPStatus
from typing import Annotated, Optional

import redis.asyncio as redis
from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import has_access
from app.helpers.database_helper import get_redis_client, get_session
from app.schemas.filter_schema import FilterPrinterDefault
from app.schemas.printer_schema import (
    FullPrinterPublicSchema,
    FullPrinterSchema,
    FullPrinterSchemaDB,
    FullPrinterUpdateSchema,
    ListFullPrinterPublicSchema,
    PrinterSuggestionsSchema,
)
from app.services.printer_service import (
    create_printer,
    delete_printer,
    get_printer_id,
    get_printer_suggestions,
    get_printers,
    update_printer,
)

logger = logging.getLogger(__name__)

printer_router = APIRouter()


async def _get_optional_redis_client(request: Request) -> Optional[redis.Redis]:
    provider = request.app.dependency_overrides.get(get_redis_client, get_redis_client)
    try:
        client = provider()
        if inspect.isawaitable(client):
            client = await client
        return client
    except Exception:
        logger.warning("Failed to resolve Redis client dependency", exc_info=True)
        return None


@printer_router.get(
    "/", summary="Get all printers", status_code=HTTPStatus.OK, response_model=ListFullPrinterPublicSchema
)
async def api_get_printers(
    session: Annotated[AsyncSession, Depends(get_session)],
    filters: Annotated[FilterPrinterDefault, Query()],
    current_user=has_access(),
):
    printers = await get_printers(session, filters)
    return printers


@printer_router.get(
    "/suggestions",
    summary="Get printer suggestions",
    status_code=HTTPStatus.OK,
    response_model=PrinterSuggestionsSchema,
)
async def api_get_printer_suggestions(
    session: Annotated[AsyncSession, Depends(get_session)],
    redis_client: Annotated[Optional[redis.Redis], Depends(_get_optional_redis_client)],
    current_user=has_access(),
):
    return await get_printer_suggestions(session, redis_client=redis_client)


@printer_router.post(
    "/", summary="Create a printer", status_code=HTTPStatus.CREATED, response_model=FullPrinterSchemaDB
)
async def api_create_printer(
    printer: FullPrinterSchema,
    session: Annotated[AsyncSession, Depends(get_session)],
    redis_client: Annotated[Optional[redis.Redis], Depends(_get_optional_redis_client)],
    current_user=has_access(),
):
    printer_db = await create_printer(session, printer, redis_client=redis_client)
    return printer_db


@printer_router.get(
    "/{id}", summary="Get a printer by id", status_code=HTTPStatus.OK, response_model=FullPrinterPublicSchema
)
async def api_get_printer(id: int, session: Annotated[AsyncSession, Depends(get_session)], current_user=has_access()):
    printer = await get_printer_id(session, id)
    return printer


@printer_router.put(
    "/{id}", summary="Update a printer by id", status_code=HTTPStatus.OK, response_model=FullPrinterSchemaDB
)
async def api_update_printer(
    id: int,
    printer: FullPrinterUpdateSchema,
    session: Annotated[AsyncSession, Depends(get_session)],
    redis_client: Annotated[Optional[redis.Redis], Depends(_get_optional_redis_client)],
    current_user=has_access(),
):
    printer_db = await update_printer(session, id, printer, redis_client=redis_client)
    return printer_db


@printer_router.delete("/{id}", summary="Delete a printer by id", status_code=HTTPStatus.NO_CONTENT)
async def api_delete_printer(
    id: int,
    session: Annotated[AsyncSession, Depends(get_session)],
    redis_client: Annotated[Optional[redis.Redis], Depends(_get_optional_redis_client)],
    current_user=has_access(),
):
    await delete_printer(session, id, redis_client=redis_client)
