from datetime import date
from http import HTTPStatus

import pytest

from app.core.auth import has_access
from app.main import app
from app.models.department_model import Department
from app.models.history_model import StatusHistory
from app.models.printer_model import Printer, Status
from app.models.user_model import (
    ApiKeyPermission,
    PermissionApiKey,
    User,
    UserApiKey,
    UsersRoleSchema,
)


@pytest.mark.asyncio
async def test_get_me_and_guest_self_service(client, guest_user: User, guest_token: str):
    headers = {"Authorization": f"Bearer {guest_token}"}

    me = client.get("/api/v1/user/me", headers=headers)
    assert me.status_code == HTTPStatus.OK
    assert me.json()["login"] == guest_user.login
    assert me.json()["role"] == UsersRoleSchema.guest.value

    first = client.post("/api/v1/user/first-access", headers=headers)
    assert first.status_code == HTTPStatus.ACCEPTED

    first_again = client.post("/api/v1/user/first-access", headers=headers)
    assert first_again.status_code == HTTPStatus.BAD_REQUEST

    bad_pw = client.put(
        "/api/v1/user/change-password",
        json={"current_password": "wrong", "new_password": "new_password_123"},
        headers=headers,
    )
    assert bad_pw.status_code == HTTPStatus.BAD_REQUEST

    ok_pw = client.put(
        "/api/v1/user/change-password",
        json={"current_password": "fake_password", "new_password": "new_password_123"},
        headers=headers,
    )
    assert ok_pw.status_code == HTTPStatus.NO_CONTENT


@pytest.mark.asyncio
async def test_admin_list_users_and_rbac_hierarchy(client, guest_token: str, member_token: str, admin_token: str):
    assert client.get("/api/v1/user/admin", headers={"Authorization": f"Bearer {guest_token}"}).status_code == (
        HTTPStatus.FORBIDDEN
    )
    assert client.get("/api/v1/user/admin", headers={"Authorization": f"Bearer {member_token}"}).status_code == (
        HTTPStatus.FORBIDDEN
    )

    expected_min_users = 3
    res = client.get("/api/v1/user/admin", headers={"Authorization": f"Bearer {admin_token}"})
    assert res.status_code == HTTPStatus.OK
    assert len(res.json()) >= expected_min_users

    member_me = client.get("/api/v1/user/me", headers={"Authorization": f"Bearer {member_token}"})
    assert member_me.status_code == HTTPStatus.OK
    assert member_me.json()["role"] == UsersRoleSchema.member.value

    admin_me = client.get("/api/v1/user/me", headers={"Authorization": f"Bearer {admin_token}"})
    assert admin_me.status_code == HTTPStatus.OK
    assert admin_me.json()["role"] == UsersRoleSchema.admin.value


@pytest.mark.asyncio
async def test_admin_change_password(client, member_user: User, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}

    bad = client.put(
        f"/api/v1/user/admin/change-password?id={member_user.id}",
        json={"admin_password": "wrong", "new_password": "changed_123"},
        headers=headers,
    )
    assert bad.status_code == HTTPStatus.BAD_REQUEST

    ok = client.put(
        f"/api/v1/user/admin/change-password?id={member_user.id}",
        json={"admin_password": "fake_password", "new_password": "changed_123"},
        headers=headers,
    )
    assert ok.status_code == HTTPStatus.NO_CONTENT


@pytest.mark.asyncio
async def test_empty_api_keys_returns_empty_list(client, member_token: str):
    res = client.get("/api/v1/user/api-key", headers={"Authorization": f"Bearer {member_token}"})
    assert res.status_code == HTTPStatus.OK
    assert res.json() == []


@pytest.mark.asyncio
async def test_api_key_scoped_to_presented_key(client, member_user: User, session):
    path = "/_test/scoped-api-key"

    async def scoped_route(user=has_access(UsersRoleSchema.member, required_api_scope="printer.read")):
        return {"user_id": user.id}

    app.add_api_route(path, scoped_route, methods=["GET"])
    try:
        perm = PermissionApiKey(name="Read Printers", code="printer.read", description="Read printers")
        key_with_scope = UserApiKey(user_id=member_user.id, api_key="key_scoped_ok")
        key_without_scope = UserApiKey(user_id=member_user.id, api_key="key_scoped_denied")
        session.add_all([perm, key_with_scope, key_without_scope])
        await session.flush()

        session.add(ApiKeyPermission(permission_id=perm.id, api_key_id=key_with_scope.id))
        await session.commit()

        assert client.get(path, headers={"X-Api-Key": "key_scoped_ok"}).status_code == HTTPStatus.OK
        assert client.get(path, headers={"X-Api-Key": "key_scoped_denied"}).status_code == HTTPStatus.FORBIDDEN
    finally:
        app.router.routes = [r for r in app.router.routes if getattr(r, "path", None) != path]


@pytest.mark.asyncio
async def test_history_status_mutations_require_auth(client, status_history: StatusHistory, status: Status):
    payload = {
        "printer_id": status_history.printer_id,
        "status_id": status.id,
        "date": str(date.today()),
        "description": "unauth",
    }
    assert client.put(f"/api/v1/history/status/{status_history.id}", json=payload).status_code == (
        HTTPStatus.UNAUTHORIZED
    )
    assert client.delete(f"/api/v1/history/status/{status_history.id}").status_code == HTTPStatus.UNAUTHORIZED


@pytest.mark.asyncio
async def test_department_delete_and_conflicts(client, department: Department, printer: Printer, member_token: str):
    headers = {"Authorization": f"Bearer {member_token}"}

    dup = client.post("/api/v1/department/", json={"name": department.name, "description": "dup"}, headers=headers)
    assert dup.status_code == HTTPStatus.CONFLICT

    blocked = client.delete(f"/api/v1/department/{department.id}", headers=headers)
    assert blocked.status_code == HTTPStatus.BAD_REQUEST

    created = client.post("/api/v1/department/", json={"name": "Empty Dept", "description": ""}, headers=headers)
    assert created.status_code == HTTPStatus.CREATED
    dept_id = created.json()["id"]

    deleted = client.delete(f"/api/v1/department/{dept_id}", headers=headers)
    assert deleted.status_code == HTTPStatus.OK


@pytest.mark.asyncio
async def test_history_by_id_returns_404_when_missing(client, member_token: str):
    headers = {"Authorization": f"Bearer {member_token}"}
    assert client.get("/api/v1/history/recharge/99999", headers=headers).status_code == HTTPStatus.NOT_FOUND
    assert client.get("/api/v1/history/maintenance/99999", headers=headers).status_code == HTTPStatus.NOT_FOUND
    assert client.get("/api/v1/history/status/99999", headers=headers).status_code == HTTPStatus.NOT_FOUND


@pytest.mark.asyncio
async def test_printer_post_returns_id_and_filtered_total(client, printer: Printer, member_token: str):
    headers = {"Authorization": f"Bearer {member_token}"}
    payload = {
        "name": "Filtered Printer",
        "brand": "HP",
        "model": "M404",
        "ip": "10.0.0.99",
        "department_id": printer.department_id,
        "status_id": printer.status_id,
        "supply_id": printer.supply_id,
        "description": "ok",
        "forecast": str(date.today()),
        "last_refill": str(date.today()),
        "last_maintenance": str(date.today()),
        "last_check": str(date.today()),
    }
    created = client.post("/api/v1/printer/", json=payload, headers=headers)
    assert created.status_code == HTTPStatus.CREATED
    assert "id" in created.json()

    filtered = client.get("/api/v1/printer/?department_id=99999", headers=headers)
    assert filtered.status_code == HTTPStatus.OK
    assert filtered.json()["total"] == 0
    assert filtered.json()["printers"] == []


@pytest.mark.asyncio
async def test_permissions_list_and_create(client, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    created = client.post(
        "/api/v1/permissions/user",
        json={"name": "Sample", "code": "sample.read", "description": "desc"},
        headers=headers,
    )
    assert created.status_code == HTTPStatus.CREATED
    listed = client.get("/api/v1/permissions/user", headers=headers)
    assert listed.status_code == HTTPStatus.OK
    assert listed.json()["total"] >= 1
