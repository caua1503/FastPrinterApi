from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import has_access
from app.helpers.database_helper import get_session
from app.schemas.dashboard_schema import DashboardSummarySchema
from app.schemas.user_schema import UsersRoleSchema
from app.services.dashboard_service import get_dashboard_summary

dashboard_router = APIRouter()


@dashboard_router.get("/dashboard", summary="Get dashboard summary", response_model=DashboardSummarySchema)
async def api_get_dashboard_summary(
    session: Annotated[AsyncSession, Depends(get_session)],
    current_user=has_access(role=UsersRoleSchema.guest),
):
    return await get_dashboard_summary(session)
