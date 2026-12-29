import logging
from datetime import date
from http import HTTPStatus
from typing import Optional

import redis.asyncio as redis
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.config import get_config
from app.helpers.redis_helper import redis_delete_value, redis_set_if_not_exists
from app.models.printer_model import Printer
from app.schemas.history_schema import AlertHistorySchema
from app.schemas.public_schema import (
    PublicPrinterInfoSchema,
    PublicPrinterRequestResponseSchema,
    PublicPrinterRequestSchema,
    PublicRequestType,
)
from app.services.history_service import create_history_alert

logger = logging.getLogger(__name__)

REQUEST_TYPE_METADATA: dict[PublicRequestType, tuple[str, str]] = {
    PublicRequestType.recarga: ("solicitacao_recarga", "recarga"),
    PublicRequestType.manutencao: ("solicitacao_manutencao", "manutenção"),
}

QR_REQUEST_RATE_LIMIT_DETAIL = (
    "Já existe uma solicitação recente deste tipo para esta impressora. Aguarde alguns minutos."
)


async def get_public_printer_info(session: AsyncSession, qr_token: str) -> PublicPrinterInfoSchema:
    query = (
        select(Printer)
        .where(Printer.qr_token == qr_token)
        .options(
            selectinload(Printer.department),
            selectinload(Printer.status),
        )
    )
    printer = await session.scalar(query)

    if not printer:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="Printer not found")

    return PublicPrinterInfoSchema(
        name=printer.name,
        brand=printer.brand,
        model=printer.model,
        department_name=printer.department.name,
        status_name=printer.status.status,
        last_refill=printer.last_refill,
        last_maintenance=printer.last_maintenance,
        last_check=printer.last_check,
    )


async def create_public_printer_request(
    session: AsyncSession,
    qr_token: str,
    payload: PublicPrinterRequestSchema,
    redis_client: Optional[redis.Redis] = None,
) -> PublicPrinterRequestResponseSchema:
    printer = await session.scalar(select(Printer).where(Printer.qr_token == qr_token))

    if not printer:
        raise HTTPException(status_code=HTTPStatus.NOT_FOUND, detail="Printer not found")

    cooldown_seconds = get_config().QR_REQUEST_COOLDOWN_SECONDS
    rate_limit_key = f"qr_req:{printer.id}:{payload.request_type.value}"
    lock_acquired = False

    if redis_client is None:
        logger.warning("Redis client unavailable for QR request rate limit; proceeding without cooldown")
    else:
        try:
            lock_acquired = await redis_set_if_not_exists(
                rate_limit_key,
                "1",
                ex=cooldown_seconds,
                redis_client=redis_client,
            )
        except Exception:
            logger.warning("Redis unavailable for QR request rate limit; proceeding without cooldown", exc_info=True)
        else:
            if not lock_acquired:
                raise HTTPException(
                    status_code=HTTPStatus.TOO_MANY_REQUESTS,
                    detail=QR_REQUEST_RATE_LIMIT_DETAIL,
                )

    alert_type, request_label = REQUEST_TYPE_METADATA[payload.request_type]
    message = f"Solicitação de {request_label} via QR Code por {payload.requester_name}"
    if payload.notes:
        message = f"{message}: {payload.notes}"

    today = date.today()
    try:
        await create_history_alert(
            AlertHistorySchema(
                printer_id=printer.id,
                date=today,
                alert_type=alert_type,
                description=message,
            ),
            session,
        )
    except Exception:
        if lock_acquired:
            try:
                await redis_delete_value(rate_limit_key, redis_client=redis_client)
            except Exception:
                logger.warning("Failed to release QR request rate limit key after DB error", exc_info=True)
        raise

    return PublicPrinterRequestResponseSchema(
        alert_type=alert_type,
        printer_name=printer.name,
        requester_name=payload.requester_name,
        date=today,
        message=message,
    )
