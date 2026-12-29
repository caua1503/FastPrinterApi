import json
from http import HTTPStatus
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.dialects import postgresql
from sqlalchemy.exc import IntegrityError

from app.schemas.filter_schema import FilterPrinterDefault
from app.schemas.printer_schema import (
    BrandSuggestionSchema,
    FullPrinterSchema,
    FullPrinterUpdateSchema,
    ListFullPrinterPublicSchema,
    ModelSuggestionSchema,
    NameSuggestionSchema,
    PrinterConnectionType,
    PrinterSuggestionsSchema,
)
from app.services.printer_service import (
    PRINTER_SUGGESTIONS_CACHE_KEY,
    PRINTER_SUGGESTIONS_CACHE_TTL_SECONDS,
    _escape_like,  # noqa: PLC2701
    _resolve_canonical_brand,  # noqa: PLC2701
    _resolve_canonical_model,  # noqa: PLC2701
    create_printer,
    delete_printer,
    get_printer_suggestions,
    get_printers,
    update_printer,
)

EXPECTED_SUGGESTIONS_KEY = "printer:suggestions:v1"
EXPECTED_SUGGESTIONS_TTL_SECONDS = 300
EXPECTED_SUGGESTIONS_QUERY_COUNT = 3
EXPECTED_UPDATE_NO_BRAND_MODEL_SCALAR_COUNT = 1


def _make_execute_result(rows: list) -> MagicMock:
    result = MagicMock()
    result.all.return_value = rows
    return result


def _make_existing_printer(**overrides) -> SimpleNamespace:
    defaults = {
        "id": 1,
        "name": "P1",
        "model": "LaserJet Pro",
        "connection_type": "network",
        "ip": "10.0.0.1",
        "host_name": None,
        "qr_token": "test-qr-token",
        "brand": "HP",
        "department_id": 1,
        "description": None,
        "forecast": None,
        "last_refill": None,
        "last_maintenance": None,
        "last_check": None,
        "status_id": 1,
        "supply_id": 1,
    }
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


def _sample_suggestions() -> PrinterSuggestionsSchema:
    return PrinterSuggestionsSchema(
        brands=[BrandSuggestionSchema(value="HP", count=2)],
        models=[ModelSuggestionSchema(value="LaserJet Pro", brand="HP", count=2)],
        names=[NameSuggestionSchema(value="Recepcao", brand="HP", model="LaserJet Pro")],
    )


def _sample_db_rows() -> list[MagicMock]:
    return [
        _make_execute_result([SimpleNamespace(brand="HP", count=2)]),
        _make_execute_result([SimpleNamespace(model="LaserJet Pro", brand="HP", count=2)]),
        _make_execute_result([SimpleNamespace(name="Recepcao", brand="HP", model="LaserJet Pro")]),
    ]


@pytest.mark.asyncio
async def test_get_printer_suggestions_cache_hit_skips_database():
    expected = _sample_suggestions()
    session = AsyncMock()
    redis_client = AsyncMock()
    redis_client.get = AsyncMock(return_value=json.dumps(expected.model_dump_json()))

    result = await get_printer_suggestions(session, redis_client=redis_client)

    assert result == expected
    redis_client.get.assert_awaited_once_with(EXPECTED_SUGGESTIONS_KEY)
    session.execute.assert_not_awaited()
    redis_client.set.assert_not_awaited()


@pytest.mark.asyncio
async def test_get_printer_suggestions_cache_miss_queries_db_and_populates_redis():
    expected = _sample_suggestions()
    session = AsyncMock()
    session.execute = AsyncMock(side_effect=_sample_db_rows())
    redis_client = AsyncMock()
    redis_client.get = AsyncMock(return_value=None)
    redis_client.set = AsyncMock()

    result = await get_printer_suggestions(session, redis_client=redis_client)

    assert PRINTER_SUGGESTIONS_CACHE_KEY == EXPECTED_SUGGESTIONS_KEY
    assert PRINTER_SUGGESTIONS_CACHE_TTL_SECONDS == EXPECTED_SUGGESTIONS_TTL_SECONDS
    assert result == expected
    assert session.execute.await_count == EXPECTED_SUGGESTIONS_QUERY_COUNT
    redis_client.set.assert_awaited_once()
    set_args = redis_client.set.call_args.args
    set_kwargs = redis_client.set.call_args.kwargs
    assert set_args[0] == EXPECTED_SUGGESTIONS_KEY
    assert set_kwargs == {"ex": EXPECTED_SUGGESTIONS_TTL_SECONDS}
    assert PrinterSuggestionsSchema.model_validate_json(json.loads(set_args[1])) == expected


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("get_side_effect", "set_side_effect"),
    [
        (ConnectionError("redis get down"), None),
        (None, ConnectionError("redis set down")),
        (ConnectionError("redis get down"), ConnectionError("redis set down")),
    ],
)
async def test_get_printer_suggestions_redis_errors_fallback_to_database(get_side_effect, set_side_effect):
    expected = _sample_suggestions()
    session = AsyncMock()
    session.execute = AsyncMock(side_effect=_sample_db_rows())
    redis_client = AsyncMock()
    redis_client.get = AsyncMock(side_effect=get_side_effect)
    redis_client.set = AsyncMock(side_effect=set_side_effect)

    result = await get_printer_suggestions(session, redis_client=redis_client)

    assert result == expected
    assert session.execute.await_count == EXPECTED_SUGGESTIONS_QUERY_COUNT


@pytest.mark.asyncio
async def test_create_printer_invalidates_suggestions_cache_after_commit():
    events: list[str] = []
    session = AsyncMock()
    session.add = MagicMock()
    session.scalar = AsyncMock(side_effect=[None, 1, 1, 1, None, None])
    session.commit = AsyncMock(side_effect=lambda: events.append("commit"))
    session.refresh = AsyncMock(side_effect=lambda obj: setattr(obj, "id", 1))
    redis_client = AsyncMock()
    redis_client.delete = AsyncMock(side_effect=lambda key: events.append(f"delete:{key}"))

    payload = FullPrinterSchema(
        supply_id=1,
        status_id=1,
        department_id=1,
        name="P1",
        brand="HP",
        model="LaserJet Pro",
        ip="10.0.0.10",
    )

    await create_printer(session, payload, redis_client=redis_client)

    assert events == ["commit", f"delete:{EXPECTED_SUGGESTIONS_KEY}"]


@pytest.mark.asyncio
async def test_update_printer_invalidates_suggestions_cache_after_commit():
    events: list[str] = []
    existing_printer = _make_existing_printer()
    session = AsyncMock()
    session.scalar = AsyncMock(return_value=existing_printer)
    session.commit = AsyncMock(side_effect=lambda: events.append("commit"))
    redis_client = AsyncMock()
    redis_client.delete = AsyncMock(side_effect=lambda key: events.append(f"delete:{key}"))

    await update_printer(session, 1, FullPrinterUpdateSchema(name="P2"), redis_client=redis_client)

    assert events == ["commit", f"delete:{EXPECTED_SUGGESTIONS_KEY}"]


@pytest.mark.asyncio
async def test_delete_printer_invalidates_suggestions_cache_after_commit():
    events: list[str] = []
    session = AsyncMock()
    session.scalar = AsyncMock(return_value=_make_existing_printer())
    session.delete = AsyncMock()
    session.commit = AsyncMock(side_effect=lambda: events.append("commit"))
    redis_client = AsyncMock()
    redis_client.delete = AsyncMock(side_effect=lambda key: events.append(f"delete:{key}"))

    await delete_printer(session, 1, redis_client=redis_client)

    assert events == ["commit", f"delete:{EXPECTED_SUGGESTIONS_KEY}"]


@pytest.mark.asyncio
async def test_mutations_do_not_invalidate_cache_on_commit_integrity_error():
    redis_client = AsyncMock()
    redis_client.delete = AsyncMock()

    create_session = AsyncMock()
    create_session.add = MagicMock()
    create_session.scalar = AsyncMock(side_effect=[None, 1, 1, 1, None, None])
    create_session.commit = AsyncMock(side_effect=IntegrityError("stmt", "params", Exception("fk")))
    with pytest.raises(HTTPException) as create_exc:
        await create_printer(
            create_session,
            FullPrinterSchema(
                supply_id=1,
                status_id=1,
                department_id=1,
                name="P1",
                brand="HP",
                model="M1",
                ip="10.0.0.10",
            ),
            redis_client=redis_client,
        )
    assert create_exc.value.status_code == HTTPStatus.CONFLICT

    update_session = AsyncMock()
    update_session.scalar = AsyncMock(return_value=_make_existing_printer())
    update_session.commit = AsyncMock(side_effect=IntegrityError("stmt", "params", Exception("fk")))
    with pytest.raises(HTTPException) as update_exc:
        await update_printer(
            update_session,
            1,
            FullPrinterUpdateSchema(name="P2"),
            redis_client=redis_client,
        )
    assert update_exc.value.status_code == HTTPStatus.CONFLICT

    delete_session = AsyncMock()
    delete_session.scalar = AsyncMock(return_value=_make_existing_printer())
    delete_session.delete = AsyncMock()
    delete_session.commit = AsyncMock(side_effect=IntegrityError("stmt", "params", Exception("fk")))
    with pytest.raises(HTTPException) as delete_exc:
        await delete_printer(delete_session, 1, redis_client=redis_client)
    assert delete_exc.value.status_code == HTTPStatus.CONFLICT

    redis_client.delete.assert_not_awaited()


@pytest.mark.asyncio
async def test_mutations_succeed_when_redis_delete_fails():
    redis_client = AsyncMock()
    redis_client.delete = AsyncMock(side_effect=ConnectionError("redis delete down"))

    create_session = AsyncMock()
    create_session.add = MagicMock()
    create_session.scalar = AsyncMock(side_effect=[None, 1, 1, 1, None, None])
    create_session.refresh = AsyncMock(side_effect=lambda obj: setattr(obj, "id", 1))
    created = await create_printer(
        create_session,
        FullPrinterSchema(
            supply_id=1,
            status_id=1,
            department_id=1,
            name="P1",
            brand="HP",
            model="M1",
            ip="10.0.0.10",
        ),
        redis_client=redis_client,
    )
    assert created.id == 1

    update_session = AsyncMock()
    update_session.scalar = AsyncMock(return_value=_make_existing_printer())
    updated = await update_printer(
        update_session,
        1,
        FullPrinterUpdateSchema(name="P2"),
        redis_client=redis_client,
    )
    assert updated.name == "P2"

    delete_session = AsyncMock()
    delete_session.scalar = AsyncMock(return_value=_make_existing_printer())
    delete_session.delete = AsyncMock()
    await delete_printer(delete_session, 1, redis_client=redis_client)


@pytest.mark.asyncio
async def test_resolve_canonical_brand_reuses_existing_or_preserves_new():
    session_hit = AsyncMock()
    session_hit.scalar = AsyncMock(return_value="HP")
    assert await _resolve_canonical_brand(session_hit, "hp") == "HP"
    stmt_hit = str(session_hit.scalar.call_args.args[0].compile(dialect=postgresql.dialect()))
    assert "lower(printer.brand)" in stmt_hit.lower()

    session_miss = AsyncMock()
    session_miss.scalar = AsyncMock(return_value=None)
    assert await _resolve_canonical_brand(session_miss, "Brother") == "Brother"


@pytest.mark.asyncio
async def test_resolve_canonical_model_reuses_existing_with_brand_case_priority():
    session_hit = AsyncMock()
    session_hit.scalar = AsyncMock(return_value="LaserJet Pro")

    result = await _resolve_canonical_model(session_hit, "laserjet pro", "HP")

    assert result == "LaserJet Pro"
    compiled = str(session_hit.scalar.call_args.args[0].compile(dialect=postgresql.dialect())).upper()
    assert "CASE" in compiled
    assert "LOWER(PRINTER.BRAND)" in compiled
    assert "PRINTER.ID ASC" in compiled

    session_miss = AsyncMock()
    session_miss.scalar = AsyncMock(return_value=None)
    assert await _resolve_canonical_model(session_miss, "EcoTank L3250", "Epson") == "EcoTank L3250"


@pytest.mark.asyncio
async def test_update_printer_without_brand_or_model_skips_canonical_queries():
    existing_printer = _make_existing_printer(brand="HP", model="LaserJet Pro")
    session = AsyncMock()
    session.scalar = AsyncMock(return_value=existing_printer)

    result = await update_printer(
        session,
        1,
        FullPrinterUpdateSchema(name="Updated Name"),
        redis_client=AsyncMock(),
    )

    assert session.scalar.await_count == EXPECTED_UPDATE_NO_BRAND_MODEL_SCALAR_COUNT
    assert result.brand == "HP"
    assert result.model == "LaserJet Pro"
    assert result.name == "Updated Name"


@pytest.mark.asyncio
async def test_update_printer_canonical_resolution_excludes_self_id():
    existing_printer = _make_existing_printer(id=7, brand="epson", model="l3250")
    session = AsyncMock()
    session.scalar = AsyncMock(side_effect=[existing_printer, None, None])

    result = await update_printer(
        session,
        7,
        FullPrinterUpdateSchema(brand="Epson", model="L3250"),
        redis_client=AsyncMock(),
    )

    assert result.brand == "Epson"
    assert result.model == "L3250"
    brand_sql = str(session.scalar.call_args_list[1].args[0].compile(dialect=postgresql.dialect())).upper()
    model_sql = str(session.scalar.call_args_list[2].args[0].compile(dialect=postgresql.dialect())).upper()
    assert "PRINTER.ID !=" in brand_sql
    assert "ORDER BY PRINTER.ID ASC" in brand_sql
    assert "PRINTER.ID !=" in model_sql


@pytest.mark.asyncio
async def test_create_printer_persists_canonical_brand_and_model():
    session = AsyncMock()
    session.add = MagicMock()
    session.scalar = AsyncMock(side_effect=[1, 1, 1, "HP", "LaserJet Pro"])
    session.refresh = AsyncMock(side_effect=lambda obj: setattr(obj, "id", 1))

    payload = FullPrinterSchema(
        supply_id=1,
        status_id=1,
        department_id=1,
        name="P1",
        brand="hp",
        model="laserjet pro",
        connection_type=PrinterConnectionType.local,
    )

    result = await create_printer(session, payload, redis_client=AsyncMock())

    assert result.brand == "HP"
    assert result.model == "LaserJet Pro"


def test_full_printer_schema_normalizes_and_rejects_blank_brand_model():
    schema = FullPrinterSchema(
        supply_id=1,
        status_id=1,
        department_id=1,
        name="P1",
        brand="  Hewlett   Packard  ",
        model="  LaserJet \t Pro   M404 ",
        connection_type=PrinterConnectionType.local,
    )
    assert schema.brand == "Hewlett Packard"
    assert schema.model == "LaserJet Pro M404"

    with pytest.raises(ValidationError):
        FullPrinterSchema(
            supply_id=1,
            status_id=1,
            department_id=1,
            name="P1",
            brand="   ",
            model="M1",
            connection_type=PrinterConnectionType.local,
        )

    with pytest.raises(ValidationError):
        FullPrinterSchema(
            supply_id=1,
            status_id=1,
            department_id=1,
            name="P1",
            brand="HP",
            model="\t  ",
            connection_type=PrinterConnectionType.local,
        )


def test_full_printer_update_schema_normalizes_accepts_none_and_rejects_blank():
    none_schema = FullPrinterUpdateSchema(brand=None, model=None)
    assert none_schema.brand is None
    assert none_schema.model is None

    normalized = FullPrinterUpdateSchema(brand="  Brother   Corp ", model="  HL   1212W ")
    assert normalized.brand == "Brother Corp"
    assert normalized.model == "HL 1212W"

    with pytest.raises(ValidationError):
        FullPrinterUpdateSchema(brand="   ")

    with pytest.raises(ValidationError):
        FullPrinterUpdateSchema(model="")


def test_escape_like_escapes_backslash_percent_and_underscore():
    assert _escape_like("HP") == "HP"
    assert _escape_like(r"100%_a\b") == r"100\%\_a\\b"


@pytest.mark.asyncio
async def test_get_printers_applies_brand_model_and_search_filters_with_escaped_like():
    session = AsyncMock()
    session.scalar = AsyncMock(return_value=0)

    filters = FilterPrinterDefault(
        brand="  HP_% ",
        model=" Laser\\Jet ",
        search=" 100%_test ",
    )

    result = await get_printers(session, filters)

    assert result == ListFullPrinterPublicSchema(total=0, count=0, printers=[])
    stmt = session.scalar.call_args.args[0]
    compiled = stmt.compile(dialect=postgresql.dialect())
    sql = str(compiled).upper()
    params = list(compiled.params.values())

    assert "ILIKE" in sql
    assert "ESCAPE '\\\\'" in sql
    assert "%HP\\_\\%%" in params
    assert "%Laser\\\\Jet%" in params
    assert "%100\\%\\_test%" in params
    assert "COALESCE(PRINTER.IP" in sql
    assert "COALESCE(PRINTER.HOST_NAME" in sql


@pytest.mark.asyncio
async def test_get_printers_ignores_whitespace_only_filters():
    session = AsyncMock()
    session.scalar = AsyncMock(return_value=0)

    filters = FilterPrinterDefault(brand="   ", model="\t", search="  ")
    await get_printers(session, filters)

    sql = str(session.scalar.call_args.args[0].compile(dialect=postgresql.dialect())).upper()
    assert "ILIKE" not in sql
