from http import HTTPStatus
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import has_access
from app.helpers.database_helper import get_session
from app.schemas.permission_schema import (
    ListPermissionApiKeySchema,
    ListPermissionUserSchema,
    PermissionApiKeySchema,
    PermissionApiKeySchemaDB,
    PermissionApiKeyUpdateSchema,
    PermissionUserSchema,
    PermissionUserSchemaDB,
    PermissionUserUpdateSchema,
)
from app.schemas.user_schema import UsersRoleSchema
from app.services.permissions_service import (
    create_permission_api_key,
    create_permission_user,
    delete_permission_api_key,
    delete_permission_user,
    get_all_permissions_api_key,
    get_all_permissions_user,
    update_permission_api_key,
    update_permission_user,
)

permissions_router = APIRouter()


@permissions_router.get(
    "/user",
    summary="Get all permissions of user (admin)",
    status_code=HTTPStatus.OK,
    response_model=ListPermissionUserSchema,
)
async def api_get_all_permissions_user(
    session: Annotated[AsyncSession, Depends(get_session)],
    current_user=has_access(role=UsersRoleSchema.admin, usage_api_key=False),
):
    result = await get_all_permissions_user(session)
    return result


@permissions_router.get(
    "/api_key",
    summary="Get all permissions of api key (admin)",
    status_code=HTTPStatus.OK,
    response_model=ListPermissionApiKeySchema,
)
async def api_get_all_permissions_api_key(
    session: Annotated[AsyncSession, Depends(get_session)],
    current_user=has_access(role=UsersRoleSchema.admin, usage_api_key=False),
):
    result = await get_all_permissions_api_key(session)
    return result


@permissions_router.post(
    "/user",
    summary="Create a new permission of user (admin)",
    status_code=HTTPStatus.CREATED,
    response_model=PermissionUserSchemaDB,
)
async def api_create_permission_user(
    permission: PermissionUserSchema,
    session: Annotated[AsyncSession, Depends(get_session)],
    current_user=has_access(role=UsersRoleSchema.admin, usage_api_key=False),
):
    result = await create_permission_user(permission, session)
    return result


@permissions_router.post(
    "/api_key",
    summary="Create a new permission of api key (admin)",
    status_code=HTTPStatus.CREATED,
    response_model=PermissionApiKeySchemaDB,
)
async def api_create_permission_api_key(
    permission: PermissionApiKeySchema,
    session: Annotated[AsyncSession, Depends(get_session)],
    current_user=has_access(role=UsersRoleSchema.admin, usage_api_key=False),
):
    result = await create_permission_api_key(permission, session)
    return result


@permissions_router.put(
    "/user/{permission_id}",
    summary="Update a permission of user (admin)",
    status_code=HTTPStatus.OK,
    response_model=PermissionUserSchemaDB,
)
async def api_update_permission_user(
    permission_id: int,
    permission: PermissionUserUpdateSchema,
    session: Annotated[AsyncSession, Depends(get_session)],
    current_user=has_access(role=UsersRoleSchema.admin, usage_api_key=False),
):
    result = await update_permission_user(permission_id, permission, session)
    return result


@permissions_router.put(
    "/api_key/{permission_id}",
    summary="Update a permission of api key (admin)",
    status_code=HTTPStatus.OK,
    response_model=PermissionApiKeySchemaDB,
)
async def api_update_permission_api_key(
    permission_id: int,
    permission: PermissionApiKeyUpdateSchema,
    session: Annotated[AsyncSession, Depends(get_session)],
    current_user=has_access(role=UsersRoleSchema.admin, usage_api_key=False),
):
    result = await update_permission_api_key(permission_id, permission, session)
    return result


@permissions_router.delete(
    "/user/{permission_id}",
    summary="Delete a permission of user (admin)",
    status_code=HTTPStatus.OK,
    response_model=PermissionUserSchemaDB,
)
async def api_delete_permission_user(
    permission_id: int,
    session: Annotated[AsyncSession, Depends(get_session)],
    current_user=has_access(role=UsersRoleSchema.admin, usage_api_key=False),
):
    result = await delete_permission_user(permission_id, session)
    return result


@permissions_router.delete(
    "/api_key/{permission_id}",
    summary="Delete a permission of api key (admin)",
    status_code=HTTPStatus.OK,
    response_model=PermissionApiKeySchemaDB,
)
async def api_delete_permission_api_key(
    permission_id: int,
    session: Annotated[AsyncSession, Depends(get_session)],
    current_user=has_access(role=UsersRoleSchema.admin, usage_api_key=False),
):
    result = await delete_permission_api_key(permission_id, session)
    return result
