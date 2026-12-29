from datetime import date, datetime, timedelta, timezone
from http import HTTPStatus

import pytest
from sqlalchemy import select

from app.models.history_model import PrinterVisit
from app.models.printer_model import Printer
from app.models.supply_model import Supply
from app.models.user_model import User

NONEXISTENT_ID = 99999
EXPECTED_OPEN_VISITS = 2
EXPECTED_FILTERED_VISITS = 2
DAY_OFFSET_ONE = 1
DAY_OFFSET_TWO = 2
DAY_OFFSET_THREE = 3
DAY_OFFSET_FIVE = 5
DAY_OFFSET_TEN = 10


def _auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _visit_payload(printer_id: int, **overrides) -> dict:
    payload = {
        "printer_id": printer_id,
        "visit_date": date.today().isoformat(),
        "supply_level": "ok",
        "planned_action": "none",
    }
    payload.update(overrides)
    return payload


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("method", "url", "json_body"),
    [
        ("GET", "/api/v1/history/visit", None),
        (
            "POST",
            "/api/v1/history/visit",
            {"printer_id": 1, "supply_level": "ok", "planned_action": "none"},
        ),
        ("GET", "/api/v1/history/visit/1", None),
        ("PUT", "/api/v1/history/visit/1", {"supply_level": "low"}),
        ("POST", "/api/v1/history/visit/1/resolve", None),
        ("DELETE", "/api/v1/history/visit/1", None),
    ],
)
async def test_visit_endpoints_require_auth(client, method: str, url: str, json_body: dict | None):
    response = client.request(method, url, json=json_body)
    assert response.status_code == HTTPStatus.UNAUTHORIZED


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("method", "url", "json_body"),
    [
        ("GET", "/api/v1/history/visit", None),
        (
            "POST",
            "/api/v1/history/visit",
            {"printer_id": 1, "supply_level": "ok", "planned_action": "none"},
        ),
        ("GET", "/api/v1/history/visit/1", None),
        ("PUT", "/api/v1/history/visit/1", {"supply_level": "low"}),
        ("POST", "/api/v1/history/visit/1/resolve", None),
        ("DELETE", "/api/v1/history/visit/1", None),
    ],
)
async def test_visit_endpoints_forbidden_for_guest(
    client, guest_token: str, method: str, url: str, json_body: dict | None
):
    response = client.request(method, url, json=json_body, headers=_auth_headers(guest_token))
    assert response.status_code == HTTPStatus.FORBIDDEN


@pytest.mark.asyncio
async def test_visit_crud_for_member(client, printer: Printer, member_user: User, member_token: str):
    headers = _auth_headers(member_token)
    next_date = (date.today() + timedelta(days=DAY_OFFSET_TWO)).isoformat()

    created = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(
            printer.id,
            supply_level="low",
            planned_action="recheck",
            next_action_date=next_date,
            notes="   ",
        ),
        headers=headers,
    )
    assert created.status_code == HTTPStatus.CREATED
    created_json = created.json()
    visit_id = created_json["id"]
    assert created_json["printer_id"] == printer.id
    assert created_json["user_id"] == member_user.id
    assert created_json["supply_level"] == "low"
    assert created_json["planned_action"] == "recheck"
    assert created_json["next_action_date"] == next_date
    assert created_json["notes"] is None

    fetched = client.get(f"/api/v1/history/visit/{visit_id}", headers=headers)
    assert fetched.status_code == HTTPStatus.OK
    assert fetched.json()["id"] == visit_id

    updated = client.put(
        f"/api/v1/history/visit/{visit_id}",
        json={"supply_level": "critical_running", "notes": "  Checked toner  "},
        headers=headers,
    )
    assert updated.status_code == HTTPStatus.OK
    assert updated.json()["supply_level"] == "critical_running"
    assert updated.json()["notes"] == "Checked toner"

    deleted = client.delete(f"/api/v1/history/visit/{visit_id}", headers=headers)
    assert deleted.status_code == HTTPStatus.NO_CONTENT


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "payload_overrides",
    [
        {"planned_action": "none", "next_action_date": date.today().isoformat()},
        {"planned_action": "recheck", "next_action_date": None},
        {"planned_action": "refill"},
        {
            "visit_date": date.today().isoformat(),
            "planned_action": "maintenance",
            "next_action_date": (date.today() - timedelta(days=DAY_OFFSET_ONE)).isoformat(),
        },
        {"supply_level": "invalid_level"},
        {"planned_action": "invalid_action"},
    ],
)
async def test_create_visit_validation_errors(client, printer: Printer, member_token: str, payload_overrides: dict):
    response = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(printer.id, **payload_overrides),
        headers=_auth_headers(member_token),
    )
    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY


@pytest.mark.asyncio
async def test_visit_not_found_endpoints(client, member_token: str):
    headers = _auth_headers(member_token)

    post_resp = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(NONEXISTENT_ID),
        headers=headers,
    )
    assert post_resp.status_code == HTTPStatus.NOT_FOUND

    get_resp = client.get(f"/api/v1/history/visit/{NONEXISTENT_ID}", headers=headers)
    assert get_resp.status_code == HTTPStatus.NOT_FOUND

    put_resp = client.put(
        f"/api/v1/history/visit/{NONEXISTENT_ID}",
        json={"supply_level": "ok"},
        headers=headers,
    )
    assert put_resp.status_code == HTTPStatus.NOT_FOUND

    resolve_resp = client.post(f"/api/v1/history/visit/{NONEXISTENT_ID}/resolve", headers=headers)
    assert resolve_resp.status_code == HTTPStatus.NOT_FOUND

    delete_resp = client.delete(f"/api/v1/history/visit/{NONEXISTENT_ID}", headers=headers)
    assert delete_resp.status_code == HTTPStatus.NOT_FOUND


@pytest.mark.asyncio
async def test_create_visit_replaces_open_visit_and_updates_last_check(
    client, session, printer: Printer, member_user: User, member_token: str
):
    headers = _auth_headers(member_token)
    printer.last_check = date.today() - timedelta(days=DAY_OFFSET_FIVE)
    await session.commit()

    first_visit_date = date.today() - timedelta(days=DAY_OFFSET_TWO)
    first_resp = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(
            printer.id,
            visit_date=first_visit_date.isoformat(),
            supply_level="low",
            planned_action="recheck",
            next_action_date=(date.today() + timedelta(days=DAY_OFFSET_ONE)).isoformat(),
        ),
        headers=headers,
    )
    assert first_resp.status_code == HTTPStatus.CREATED
    first_id = first_resp.json()["id"]

    second_visit_date = date.today()
    second_resp = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(
            printer.id,
            visit_date=second_visit_date.isoformat(),
            supply_level="critical_running",
            planned_action="refill",
            next_action_date=(date.today() + timedelta(days=DAY_OFFSET_TWO)).isoformat(),
        ),
        headers=headers,
    )
    assert second_resp.status_code == HTTPStatus.CREATED
    second_json = second_resp.json()
    assert second_json["user_id"] == member_user.id
    assert second_json["resolved_at"] is None

    old_visit = client.get(f"/api/v1/history/visit/{first_id}", headers=headers)
    assert old_visit.status_code == HTTPStatus.OK
    assert old_visit.json()["resolved_reason"] == "new_visit"
    assert old_visit.json()["resolved_at"] is not None

    printer_resp = client.get(f"/api/v1/printer/{printer.id}", headers=headers)
    assert printer_resp.status_code == HTTPStatus.OK
    assert printer_resp.json()["last_check"] == second_visit_date.isoformat()


@pytest.mark.asyncio
async def test_visit_estimated_refill_date_and_clear_printer_forecast(client, printer: Printer, member_token: str):
    headers = _auth_headers(member_token)
    initial_forecast = printer.forecast.isoformat()

    without_estimate = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(printer.id, supply_level="ok", planned_action="none"),
        headers=headers,
    )
    assert without_estimate.status_code == HTTPStatus.CREATED

    printer_after_omit = client.get(f"/api/v1/printer/{printer.id}", headers=headers)
    assert printer_after_omit.status_code == HTTPStatus.OK
    assert printer_after_omit.json()["forecast"] == initial_forecast

    new_forecast = (date.today() + timedelta(days=DAY_OFFSET_TEN)).isoformat()
    with_estimate = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(
            printer.id,
            supply_level="low",
            planned_action="none",
            estimated_refill_date=new_forecast,
        ),
        headers=headers,
    )
    assert with_estimate.status_code == HTTPStatus.CREATED

    printer_after_update = client.get(f"/api/v1/printer/{printer.id}", headers=headers)
    assert printer_after_update.status_code == HTTPStatus.OK
    assert printer_after_update.json()["forecast"] == new_forecast

    cleared = client.put(f"/api/v1/printer/{printer.id}", json={"forecast": None}, headers=headers)
    assert cleared.status_code == HTTPStatus.OK
    assert cleared.json()["forecast"] is None


@pytest.mark.asyncio
@pytest.mark.parametrize("planned_action", ["recheck", "refill"])
async def test_recharge_closes_recheck_and_refill_visits_and_clears_forecast(
    client, printer: Printer, supply: Supply, member_token: str, planned_action: str
):
    headers = _auth_headers(member_token)
    visit_date = date.today()
    next_date = (visit_date + timedelta(days=DAY_OFFSET_TWO)).isoformat()

    created_visit = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(
            printer.id,
            visit_date=visit_date.isoformat(),
            supply_level="critical_running",
            planned_action=planned_action,
            next_action_date=next_date,
        ),
        headers=headers,
    )
    assert created_visit.status_code == HTTPStatus.CREATED
    visit_id = created_visit.json()["id"]

    recharge_resp = client.post(
        "/api/v1/history/recharge",
        json={
            "printer_id": printer.id,
            "date": visit_date.isoformat(),
            "event_type": "Refill",
            "supply_id": supply.id,
            "description": "Refilled toner",
        },
        headers=headers,
    )
    assert recharge_resp.status_code == HTTPStatus.CREATED

    visit_after = client.get(f"/api/v1/history/visit/{visit_id}", headers=headers)
    assert visit_after.status_code == HTTPStatus.OK
    assert visit_after.json()["resolved_reason"] == "refill"
    assert visit_after.json()["resolved_at"] is not None

    printer_after = client.get(f"/api/v1/printer/{printer.id}", headers=headers)
    assert printer_after.status_code == HTTPStatus.OK
    assert printer_after.json()["forecast"] is None


@pytest.mark.asyncio
async def test_recharge_preserves_maintenance_and_ignores_retroactive_refill(
    client, printer: Printer, printer2: Printer, supply: Supply, member_token: str
):
    headers = _auth_headers(member_token)
    today = date.today()
    future_next = (today + timedelta(days=DAY_OFFSET_THREE)).isoformat()
    future_forecast = (today + timedelta(days=DAY_OFFSET_FIVE)).isoformat()

    maint_visit = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(
            printer.id,
            visit_date=today.isoformat(),
            supply_level="ok",
            planned_action="maintenance",
            next_action_date=future_next,
            estimated_refill_date=future_forecast,
        ),
        headers=headers,
    )
    assert maint_visit.status_code == HTTPStatus.CREATED

    refill_visit = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(
            printer2.id,
            visit_date=today.isoformat(),
            supply_level="empty",
            planned_action="refill",
            next_action_date=future_next,
        ),
        headers=headers,
    )
    assert refill_visit.status_code == HTTPStatus.CREATED

    maint_recharge = client.post(
        "/api/v1/history/recharge",
        json={
            "printer_id": printer.id,
            "date": today.isoformat(),
            "event_type": "Refill",
            "supply_id": supply.id,
            "description": "Should not close maintenance",
        },
        headers=headers,
    )
    assert maint_recharge.status_code == HTTPStatus.CREATED

    retro_recharge = client.post(
        "/api/v1/history/recharge",
        json={
            "printer_id": printer2.id,
            "date": (today - timedelta(days=DAY_OFFSET_ONE)).isoformat(),
            "event_type": "Refill",
            "supply_id": supply.id,
            "description": "Retroactive refill",
        },
        headers=headers,
    )
    assert retro_recharge.status_code == HTTPStatus.CREATED

    maint_after = client.get(f"/api/v1/history/visit/{maint_visit.json()['id']}", headers=headers)
    assert maint_after.status_code == HTTPStatus.OK
    assert maint_after.json()["resolved_at"] is None
    assert maint_after.json()["resolved_reason"] is None

    printer_after = client.get(f"/api/v1/printer/{printer.id}", headers=headers)
    assert printer_after.status_code == HTTPStatus.OK
    assert printer_after.json()["forecast"] == future_forecast

    refill_after = client.get(f"/api/v1/history/visit/{refill_visit.json()['id']}", headers=headers)
    assert refill_after.status_code == HTTPStatus.OK
    assert refill_after.json()["resolved_at"] is None
    assert refill_after.json()["resolved_reason"] is None


@pytest.mark.asyncio
@pytest.mark.parametrize("planned_action", ["recheck", "maintenance"])
async def test_maintenance_closes_recheck_and_maintenance_visits(
    client, printer: Printer, member_token: str, planned_action: str
):
    headers = _auth_headers(member_token)
    visit_date = date.today()

    created_visit = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(
            printer.id,
            visit_date=visit_date.isoformat(),
            supply_level="low",
            planned_action=planned_action,
            next_action_date=(visit_date + timedelta(days=DAY_OFFSET_TWO)).isoformat(),
        ),
        headers=headers,
    )
    assert created_visit.status_code == HTTPStatus.CREATED
    visit_id = created_visit.json()["id"]

    maint_resp = client.post(
        "/api/v1/history/maintenance",
        json={
            "printer_id": printer.id,
            "date": visit_date.isoformat(),
            "event_type": "preventive",
            "description": "Cleaned rollers",
        },
        headers=headers,
    )
    assert maint_resp.status_code == HTTPStatus.CREATED

    visit_after = client.get(f"/api/v1/history/visit/{visit_id}", headers=headers)
    assert visit_after.status_code == HTTPStatus.OK
    assert visit_after.json()["resolved_reason"] == "maintenance"
    assert visit_after.json()["resolved_at"] is not None


@pytest.mark.asyncio
async def test_maintenance_ignores_retroactive_event(client, printer: Printer, printer2: Printer, member_token: str):
    headers = _auth_headers(member_token)
    today = date.today()

    created_visit = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(
            printer.id,
            visit_date=today.isoformat(),
            supply_level="ok",
            planned_action="maintenance",
            next_action_date=(today + timedelta(days=DAY_OFFSET_TWO)).isoformat(),
        ),
        headers=headers,
    )
    assert created_visit.status_code == HTTPStatus.CREATED
    visit_id = created_visit.json()["id"]

    refill_visit = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(
            printer2.id,
            visit_date=today.isoformat(),
            supply_level="low",
            planned_action="refill",
            next_action_date=(today + timedelta(days=DAY_OFFSET_TWO)).isoformat(),
        ),
        headers=headers,
    )
    assert refill_visit.status_code == HTTPStatus.CREATED

    retro_maint = client.post(
        "/api/v1/history/maintenance",
        json={
            "printer_id": printer.id,
            "date": (today - timedelta(days=DAY_OFFSET_ONE)).isoformat(),
            "event_type": "cleaning",
            "description": "Retroactive maintenance",
        },
        headers=headers,
    )
    assert retro_maint.status_code == HTTPStatus.CREATED

    current_maint = client.post(
        "/api/v1/history/maintenance",
        json={
            "printer_id": printer2.id,
            "date": today.isoformat(),
            "event_type": "cleaning",
            "description": "Should not close refill visit",
        },
        headers=headers,
    )
    assert current_maint.status_code == HTTPStatus.CREATED

    visit_after = client.get(f"/api/v1/history/visit/{visit_id}", headers=headers)
    assert visit_after.status_code == HTTPStatus.OK
    assert visit_after.json()["resolved_at"] is None
    assert visit_after.json()["resolved_reason"] is None

    refill_after = client.get(f"/api/v1/history/visit/{refill_visit.json()['id']}", headers=headers)
    assert refill_after.status_code == HTTPStatus.OK
    assert refill_after.json()["resolved_at"] is None
    assert refill_after.json()["resolved_reason"] is None


@pytest.mark.asyncio
async def test_resolve_visit_idempotent_and_rejects_none_action(client, printer: Printer, member_token: str):
    headers = _auth_headers(member_token)

    open_visit = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(
            printer.id,
            supply_level="low",
            planned_action="recheck",
            next_action_date=(date.today() + timedelta(days=DAY_OFFSET_ONE)).isoformat(),
        ),
        headers=headers,
    )
    assert open_visit.status_code == HTTPStatus.CREATED
    open_id = open_visit.json()["id"]

    first_resolve = client.post(f"/api/v1/history/visit/{open_id}/resolve", headers=headers)
    assert first_resolve.status_code == HTTPStatus.OK
    first_json = first_resolve.json()
    assert first_json["resolved_reason"] == "manual"
    assert first_json["resolved_at"] is not None

    second_resolve = client.post(f"/api/v1/history/visit/{open_id}/resolve", headers=headers)
    assert second_resolve.status_code == HTTPStatus.OK
    second_json = second_resolve.json()
    assert second_json["resolved_reason"] == "manual"
    assert second_json["resolved_at"] == first_json["resolved_at"]

    none_visit = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(printer.id, supply_level="ok", planned_action="none"),
        headers=headers,
    )
    assert none_visit.status_code == HTTPStatus.CREATED

    reject_resolve = client.post(f"/api/v1/history/visit/{none_visit.json()['id']}/resolve", headers=headers)
    assert reject_resolve.status_code == HTTPStatus.BAD_REQUEST


@pytest.mark.asyncio
async def test_update_visit_partial_fields_resets_alerted_at_and_validates(
    client, session, printer: Printer, member_token: str
):
    headers = _auth_headers(member_token)
    today = date.today()
    initial_next = (today + timedelta(days=DAY_OFFSET_ONE)).isoformat()

    created = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(
            printer.id,
            visit_date=today.isoformat(),
            supply_level="low",
            planned_action="recheck",
            next_action_date=initial_next,
            notes="Initial note",
        ),
        headers=headers,
    )
    assert created.status_code == HTTPStatus.CREATED
    visit_id = created.json()["id"]

    visit_db = await session.scalar(select(PrinterVisit).where(PrinterVisit.id == visit_id))
    assert visit_db is not None
    visit_db.alerted_at = datetime.now(timezone.utc).replace(tzinfo=None)
    await session.commit()

    rescheduled_date = (today + timedelta(days=DAY_OFFSET_FIVE)).isoformat()
    rescheduled = client.put(
        f"/api/v1/history/visit/{visit_id}",
        json={"next_action_date": rescheduled_date},
        headers=headers,
    )
    assert rescheduled.status_code == HTTPStatus.OK
    assert rescheduled.json()["next_action_date"] == rescheduled_date
    assert rescheduled.json()["alerted_at"] is None

    invalid_null_date = client.put(
        f"/api/v1/history/visit/{visit_id}",
        json={"next_action_date": None},
        headers=headers,
    )
    assert invalid_null_date.status_code == HTTPStatus.UNPROCESSABLE_ENTITY

    invalid_past_date = client.put(
        f"/api/v1/history/visit/{visit_id}",
        json={"next_action_date": (today - timedelta(days=DAY_OFFSET_ONE)).isoformat()},
        headers=headers,
    )
    assert invalid_past_date.status_code == HTTPStatus.UNPROCESSABLE_ENTITY

    cleared_action = client.put(
        f"/api/v1/history/visit/{visit_id}",
        json={"planned_action": "none"},
        headers=headers,
    )
    assert cleared_action.status_code == HTTPStatus.OK
    assert cleared_action.json()["planned_action"] == "none"
    assert cleared_action.json()["next_action_date"] is None

    updated_visit_date = (today + timedelta(days=DAY_OFFSET_TWO)).isoformat()
    cleared_notes = client.put(
        f"/api/v1/history/visit/{visit_id}",
        json={"visit_date": updated_visit_date, "notes": None},
        headers=headers,
    )
    assert cleared_notes.status_code == HTTPStatus.OK
    assert cleared_notes.json()["visit_date"] == updated_visit_date
    assert cleared_notes.json()["notes"] is None
    assert cleared_notes.json()["supply_level"] == "low"

    printer_after_put = client.get(f"/api/v1/printer/{printer.id}", headers=headers)
    assert printer_after_put.status_code == HTTPStatus.OK
    assert printer_after_put.json()["last_check"] == updated_visit_date


@pytest.mark.asyncio
async def test_delete_visit_recalculates_printer_last_check(client, printer: Printer, member_token: str):
    headers = _auth_headers(member_token)
    older_date = date.today() - timedelta(days=DAY_OFFSET_THREE)
    newer_date = date.today() + timedelta(days=DAY_OFFSET_ONE)

    older_visit = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(printer.id, visit_date=older_date.isoformat()),
        headers=headers,
    )
    assert older_visit.status_code == HTTPStatus.CREATED

    newer_visit = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(printer.id, visit_date=newer_date.isoformat()),
        headers=headers,
    )
    assert newer_visit.status_code == HTTPStatus.CREATED

    delete_newer = client.delete(f"/api/v1/history/visit/{newer_visit.json()['id']}", headers=headers)
    assert delete_newer.status_code == HTTPStatus.NO_CONTENT

    printer_after_first_delete = client.get(f"/api/v1/printer/{printer.id}", headers=headers)
    assert printer_after_first_delete.status_code == HTTPStatus.OK
    assert printer_after_first_delete.json()["last_check"] == older_date.isoformat()

    delete_older = client.delete(f"/api/v1/history/visit/{older_visit.json()['id']}", headers=headers)
    assert delete_older.status_code == HTTPStatus.NO_CONTENT

    printer_after_second_delete = client.get(f"/api/v1/printer/{printer.id}", headers=headers)
    assert printer_after_second_delete.status_code == HTTPStatus.OK
    assert printer_after_second_delete.json()["last_check"] is None


@pytest.mark.asyncio
async def test_list_visits_only_open_and_filters(client, printer: Printer, printer2: Printer, member_token: str):
    headers = _auth_headers(member_token)
    today = date.today()
    later_date = (today + timedelta(days=DAY_OFFSET_FIVE)).isoformat()
    earlier_date = (today + timedelta(days=DAY_OFFSET_TWO)).isoformat()

    resolved_visit = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(
            printer.id,
            visit_date=(today - timedelta(days=DAY_OFFSET_TWO)).isoformat(),
            planned_action="recheck",
            next_action_date=(today + timedelta(days=DAY_OFFSET_ONE)).isoformat(),
        ),
        headers=headers,
    )
    assert resolved_visit.status_code == HTTPStatus.CREATED

    open_later = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(
            printer.id,
            visit_date=today.isoformat(),
            planned_action="refill",
            next_action_date=later_date,
        ),
        headers=headers,
    )
    assert open_later.status_code == HTTPStatus.CREATED

    none_visit = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(
            printer2.id,
            visit_date=(today - timedelta(days=DAY_OFFSET_ONE)).isoformat(),
            planned_action="none",
        ),
        headers=headers,
    )
    assert none_visit.status_code == HTTPStatus.CREATED

    open_earlier = client.post(
        "/api/v1/history/visit",
        json=_visit_payload(
            printer2.id,
            visit_date=today.isoformat(),
            planned_action="maintenance",
            next_action_date=earlier_date,
        ),
        headers=headers,
    )
    assert open_earlier.status_code == HTTPStatus.CREATED

    only_open_resp = client.get("/api/v1/history/visit?only_open=true", headers=headers)
    assert only_open_resp.status_code == HTTPStatus.OK
    only_open_json = only_open_resp.json()
    assert only_open_json["total"] == EXPECTED_OPEN_VISITS
    assert [visit["id"] for visit in only_open_json["visits"]] == [
        open_earlier.json()["id"],
        open_later.json()["id"],
    ]

    due_resp = client.get(f"/api/v1/history/visit?only_open=true&due_until={earlier_date}", headers=headers)
    assert due_resp.status_code == HTTPStatus.OK
    assert due_resp.json()["total"] == 1
    assert due_resp.json()["visits"][0]["id"] == open_earlier.json()["id"]

    by_printer_resp = client.get(f"/api/v1/history/visit?printer_id={printer.id}&order_by=asc", headers=headers)
    assert by_printer_resp.status_code == HTTPStatus.OK
    assert by_printer_resp.json()["total"] == EXPECTED_FILTERED_VISITS
    assert [visit["id"] for visit in by_printer_resp.json()["visits"]] == [
        resolved_visit.json()["id"],
        open_later.json()["id"],
    ]

    paginated_resp = client.get(
        f"/api/v1/history/visit?time_start={today.isoformat()}&time_end={today.isoformat()}&limit=1&offset=1",
        headers=headers,
    )
    assert paginated_resp.status_code == HTTPStatus.OK
    assert paginated_resp.json()["total"] == EXPECTED_FILTERED_VISITS
    assert len(paginated_resp.json()["visits"]) == 1
