from http import HTTPStatus
from typing import Annotated, Optional

import redis.asyncio as redis
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.helpers.database_helper import get_session
from app.helpers.redis_helper import get_optional_redis_client
from app.schemas.public_schema import (
    PublicPrinterInfoSchema,
    PublicPrinterRequestResponseSchema,
    PublicPrinterRequestSchema,
)
from app.services.public_service import create_public_printer_request, get_public_printer_info

public_router = APIRouter()


@public_router.get(
    "/printer/{qr_token}",
    summary="Get public printer information by QR token",
    status_code=HTTPStatus.OK,
    response_model=PublicPrinterInfoSchema,
)
async def api_get_public_printer(
    qr_token: str,
    session: Annotated[AsyncSession, Depends(get_session)],
):
    return await get_public_printer_info(session, qr_token)


@public_router.post(
    "/printer/{qr_token}/request",
    summary="Create a public service request for a printer via QR token",
    status_code=HTTPStatus.CREATED,
    response_model=PublicPrinterRequestResponseSchema,
)
async def api_create_public_printer_request(
    qr_token: str,
    payload: PublicPrinterRequestSchema,
    session: Annotated[AsyncSession, Depends(get_session)],
    redis_client: Annotated[Optional[redis.Redis], Depends(get_optional_redis_client)],
):
    return await create_public_printer_request(session, qr_token, payload, redis_client=redis_client)
