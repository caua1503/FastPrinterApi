from datetime import date, timedelta
from http import HTTPStatus
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError

from app.core.scheduler import job_update_all_printers_maintenance
from app.models.history_model import AlertHistory, MaintenanceInfoHistory, StatusHistory
from app.models.maintenance_model import PrinterMaintenanceInfo
from app.schemas.filter_schema import FilterBase
from app.schemas.maintenance_schema import MaintenanceBatchUpdateSchema, PrinterMaintenanceForecastSchema
from app.schemas.printer_schema import (
    FullPrinterSchema,
    FullPrinterUpdateSchema,
    PrinterConnectionType,
)
from app.services.maintenance_service import (
    extract_dates_recharge,
    get_all_printers_maintenance_info,
    get_printer_maintenance_info,
    get_printer_maintenance_info_service,
    refresh_printer_maintenance_info,
)
from app.services.printer_service import (
    _validate_printer_fks,  # noqa: PLC2701
    create_printer,
    delete_printer,
    update_printer,
)

EXPECTED_FULL_PCT = 100.0
EXPECTED_ZERO_PCT = 0.0
EXPECTED_REFILL_RECORDS = 12
EXPECTED_15_DAYS = 15
EXPECTED_CREATE_NON_NETWORK_SCALAR_COUNT = 5
EXPECTED_UPDATE_CONFLICT_SCALAR_COUNT = 2
EXPECTED_NEW_STATUS_ID = 2


def _make_scalars_result(items: list) -> MagicMock:
    result = MagicMock()
    result.all.return_value = items
    return result


@pytest.mark.asyncio
async def test_extract_dates_recharge_does_not_truncate_limit():
    today = date.today()
    dates = [today - timedelta(days=i * 10) for i in range(EXPECTED_REFILL_RECORDS)]
    session = AsyncMock()
    session.scalars = AsyncMock(return_value=_make_scalars_result(dates))

    result = await extract_dates_recharge(1, session, FilterBase(limit=10))

    assert len(result) == EXPECTED_REFILL_RECORDS
    stmt = session.scalars.call_args.args[0]
    assert "LIMIT" not in str(stmt).upper()


@pytest.mark.asyncio
async def test_get_all_printers_maintenance_info_without_history_and_no_stream_scalars():
    session = AsyncMock()
    session.add_all = MagicMock()
    session.stream_scalars = AsyncMock(side_effect=AssertionError("stream_scalars must not be called"))
    session.scalars = AsyncMock(
        side_effect=[
            _make_scalars_result([1]),
            _make_scalars_result([]),
            _make_scalars_result([]),
        ]
    )
    session.scalar = AsyncMock(return_value=None)

    result = await get_all_printers_maintenance_info(session)

    assert result == MaintenanceBatchUpdateSchema(updated=1)
    session.stream_scalars.assert_not_called()
    session.commit.assert_awaited_once()
    added_objects = session.add_all.call_args.args[0]
    assert any(isinstance(obj, MaintenanceInfoHistory) for obj in added_objects)
    maintenance_infos = [obj for obj in added_objects if isinstance(obj, PrinterMaintenanceInfo)]
    assert len(maintenance_infos) == 1
    assert maintenance_infos[0].next_refill is None
    assert maintenance_infos[0].refill_percentage == EXPECTED_ZERO_PCT
    assert maintenance_infos[0].next_cleaning is None
    assert maintenance_infos[0].cleaning_percentage == EXPECTED_ZERO_PCT


@pytest.mark.asyncio
async def test_get_all_printers_maintenance_info_uses_over_10_history_records():
    today = date.today()
    # 10 recent dates (10d apart) + 2 older dates (40d apart) -> mean interval is 15d (vs 10d if truncated)
    refill_dates = [today - timedelta(days=i * 10) for i in range(10)] + [
        today - timedelta(days=130),
        today - timedelta(days=170),
    ]
    session = AsyncMock()
    session.add_all = MagicMock()
    session.scalars = AsyncMock(
        side_effect=[
            _make_scalars_result([1]),
            _make_scalars_result(refill_dates),
            _make_scalars_result([]),
        ]
    )
    session.scalar = AsyncMock(return_value=None)

    result = await get_all_printers_maintenance_info(session, filters=FilterBase(limit=10))

    assert result == MaintenanceBatchUpdateSchema(updated=1)
    added_objects = session.add_all.call_args.args[0]
    maintenance_info = next(obj for obj in added_objects if isinstance(obj, PrinterMaintenanceInfo))
    assert maintenance_info.next_refill == today + timedelta(days=EXPECTED_15_DAYS)


@pytest.mark.asyncio
async def test_get_all_printers_maintenance_info_deduplicates_limpeza_urgente():
    today = date.today()
    trash_dates = [today - timedelta(days=10), today - timedelta(days=20)]

    # First run: no existing AlertHistory -> adds one AlertHistory
    session1 = AsyncMock()
    session1.add_all = MagicMock()
    session1.scalars = AsyncMock(
        side_effect=[
            _make_scalars_result([1]),
            _make_scalars_result([]),
            _make_scalars_result(trash_dates),
        ]
    )
    session1.scalar = AsyncMock(side_effect=[None, None])

    await get_all_printers_maintenance_info(session1)
    added_first = session1.add_all.call_args.args[0]
    alerts_first = [obj for obj in added_first if isinstance(obj, AlertHistory)]
    assert len(alerts_first) == 1
    assert alerts_first[0].alert_type == "limpeza_urgente"
    session1.commit.assert_awaited_once()

    # Second run: AlertHistory already exists -> does NOT add duplicate AlertHistory
    existing_info = SimpleNamespace(
        next_refill=None,
        refill_percentage=0.0,
        cleaning_percentage=0.0,
        next_cleaning=None,
        last_update=today,
    )
    session2 = AsyncMock()
    session2.add_all = MagicMock()
    session2.scalars = AsyncMock(
        side_effect=[
            _make_scalars_result([1]),
            _make_scalars_result([]),
            _make_scalars_result(trash_dates),
        ]
    )
    session2.scalar = AsyncMock(side_effect=[99, existing_info])

    await get_all_printers_maintenance_info(session2)
    added_second = session2.add_all.call_args.args[0]
    alerts_second = [obj for obj in added_second if isinstance(obj, AlertHistory)]
    assert alerts_second == []
    assert existing_info.cleaning_percentage == EXPECTED_FULL_PCT
    session2.commit.assert_awaited_once()


@pytest.mark.asyncio
async def test_get_printer_maintenance_info_not_found():
    session = AsyncMock()
    session.scalar = AsyncMock(return_value=None)

    with pytest.raises(HTTPException) as exc_info:
        await get_printer_maintenance_info(999, session)

    assert exc_info.value.status_code == HTTPStatus.NOT_FOUND


@pytest.mark.asyncio
async def test_get_printer_maintenance_info_service_returns_typed_forecast_schema():
    today = date.today()
    existing_info = SimpleNamespace(
        last_update=today,
        next_refill=today + timedelta(days=5),
        refill_percentage=50.0,
        next_cleaning=today + timedelta(days=3),
        cleaning_percentage=25.0,
    )
    session = AsyncMock()
    session.scalar = AsyncMock(side_effect=[1, existing_info])

    result = await get_printer_maintenance_info_service(1, session)

    assert isinstance(result, PrinterMaintenanceForecastSchema)
    assert result.id == 1
    assert result.next_recharge == today + timedelta(days=5)
    assert isinstance(result.percentage, float)
    assert result.trash_cleaning_next_time == today + timedelta(days=3)
    assert isinstance(result.trash_cleaning_percentage, float)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("side_effect", "expected_detail"),
    [
        ([None], "Department not found"),
        ([1, None], "Status not found"),
        ([1, 1, None], "Supply not found"),
    ],
)
async def test_validate_printer_fks_raises_404(side_effect, expected_detail):
    session = AsyncMock()
    session.scalar = AsyncMock(side_effect=side_effect)

    with pytest.raises(HTTPException) as exc_info:
        await _validate_printer_fks(session, department_id=1, status_id=2, supply_id=3)

    assert exc_info.value.status_code == HTTPStatus.NOT_FOUND
    assert exc_info.value.detail == expected_detail


@pytest.mark.asyncio
async def test_create_and_update_printer_handle_integrity_error():
    session = AsyncMock()
    session.add = MagicMock()
    session.scalar = AsyncMock(side_effect=[None, 1, 1, 1, None, None])
    session.commit = AsyncMock(side_effect=IntegrityError("stmt", "params", Exception("fk")))

    payload = FullPrinterSchema(
        supply_id=1,
        status_id=1,
        department_id=1,
        name="P1",
        brand="HP",
        model="M1",
        ip="10.0.0.1",
    )
    with pytest.raises(HTTPException) as create_exc:
        await create_printer(session, payload)
    assert create_exc.value.status_code == HTTPStatus.CONFLICT
    session.rollback.assert_awaited_once()

    existing_printer = SimpleNamespace(
        id=1,
        name="P1",
        model="M1",
        connection_type="network",
        ip="10.0.0.1",
        host_name=None,
        brand="HP",
        department_id=1,
        description=None,
        forecast=None,
        last_refill=None,
        last_maintenance=None,
        last_check=None,
        status_id=1,
        supply_id=1,
    )
    session_upd = AsyncMock()
    session_upd.scalar = AsyncMock(side_effect=[existing_printer, 1, 1, 1])
    session_upd.commit = AsyncMock(side_effect=IntegrityError("stmt", "params", Exception("fk")))

    with pytest.raises(HTTPException) as update_exc:
        await update_printer(
            session_upd,
            1,
            FullPrinterUpdateSchema(name="P2", department_id=1, status_id=1, supply_id=1),
        )
    assert update_exc.value.status_code == HTTPStatus.CONFLICT
    session_upd.rollback.assert_awaited_once()


@pytest.mark.asyncio
async def test_delete_printer_integrity_error_returns_409():
    session = AsyncMock()
    session.scalar = AsyncMock(return_value=SimpleNamespace(id=1))
    session.delete = AsyncMock()
    session.commit = AsyncMock(side_effect=IntegrityError("stmt", "params", Exception("fk")))

    with pytest.raises(HTTPException) as exc_info:
        await delete_printer(session, 1)

    assert exc_info.value.status_code == HTTPStatus.CONFLICT
    assert exc_info.value.detail == "Printer has linked history records and cannot be deleted"
    session.rollback.assert_awaited_once()


@pytest.mark.asyncio
async def test_job_update_all_printers_maintenance_calls_without_filter_limit():
    mock_session = AsyncMock()

    async def _fake_get_session():
        yield mock_session

    mock_batch_update = AsyncMock()
    with (
        patch("app.core.scheduler.get_session", _fake_get_session),
        patch("app.services.maintenance_service.get_all_printers_maintenance_info", mock_batch_update),
    ):
        await job_update_all_printers_maintenance()

    mock_batch_update.assert_awaited_once_with(mock_session)


def _make_existing_printer(**overrides) -> SimpleNamespace:
    defaults = {
        "id": 1,
        "name": "P1",
        "model": "M1",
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


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("connection_type", "ip", "host_name"),
    [
        (PrinterConnectionType.local, None, None),
        (PrinterConnectionType.shared, None, "PC-01"),
        (PrinterConnectionType.shared, "10.0.0.2", None),
        (PrinterConnectionType.shared, "10.0.0.2", "PC-01"),
    ],
)
async def test_create_printer_non_network_skips_ip_uniqueness_query(connection_type, ip, host_name):
    session = AsyncMock()
    session.add = MagicMock()
    session.scalar = AsyncMock(side_effect=[1, 1, 1, None, None])
    session.refresh = AsyncMock(side_effect=lambda obj: setattr(obj, "id", 1))
    redis_client = AsyncMock()

    payload = FullPrinterSchema(
        supply_id=1,
        status_id=1,
        department_id=1,
        name="P1",
        brand="HP",
        model="M1",
        connection_type=connection_type,
        ip=ip,
        host_name=host_name,
    )

    result = await create_printer(session, payload, redis_client=redis_client)

    assert session.scalar.await_count == EXPECTED_CREATE_NON_NETWORK_SCALAR_COUNT
    assert all("connection_type" not in str(call.args[0]) for call in session.scalar.call_args_list)
    assert result.connection_type == connection_type
    assert result.ip == ip
    assert result.host_name == host_name


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("initial", "payload_kwargs", "expected_ip", "expected_host_name"),
    [
        (
            {"connection_type": "shared", "ip": "10.0.0.1", "host_name": None},
            {"ip": "", "host_name": "PC-01"},
            None,
            "PC-01",
        ),
        (
            {"connection_type": "shared", "ip": "10.0.0.1", "host_name": "PC-01"},
            {"ip": None},
            None,
            "PC-01",
        ),
        (
            {"connection_type": "shared", "ip": "10.0.0.1", "host_name": "PC-01"},
            {"host_name": ""},
            "10.0.0.1",
            None,
        ),
        (
            {"connection_type": "local", "ip": "10.0.0.1", "host_name": "PC-01"},
            {"ip": None, "host_name": ""},
            None,
            None,
        ),
    ],
)
async def test_update_printer_clears_connection_fields_via_fields_set(
    initial, payload_kwargs, expected_ip, expected_host_name
):
    existing_printer = _make_existing_printer(**initial)
    session = AsyncMock()
    session.scalar = AsyncMock(return_value=existing_printer)

    result = await update_printer(
        session,
        1,
        FullPrinterUpdateSchema(**payload_kwargs),
        redis_client=AsyncMock(),
    )

    assert existing_printer.ip == expected_ip
    assert existing_printer.host_name == expected_host_name
    assert result.ip == expected_ip
    assert result.host_name == expected_host_name
    session.commit.assert_awaited_once()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("initial", "payload_kwargs", "expected_detail"),
    [
        (
            {"connection_type": "local", "ip": None, "host_name": None},
            {"connection_type": PrinterConnectionType.network},
            "IP is required for network printers",
        ),
        (
            {"connection_type": "network", "ip": "10.0.0.1", "host_name": None},
            {"ip": ""},
            "IP is required for network printers",
        ),
        (
            {"connection_type": "network", "ip": "10.0.0.1", "host_name": None},
            {"ip": None},
            "IP is required for network printers",
        ),
        (
            {"connection_type": "shared", "ip": None, "host_name": "PC-01"},
            {"host_name": ""},
            "IP or host_name is required for shared printers",
        ),
        (
            {"connection_type": "shared", "ip": None, "host_name": "PC-01"},
            {"host_name": None},
            "IP or host_name is required for shared printers",
        ),
    ],
)
async def test_update_printer_validates_effective_connection_422(initial, payload_kwargs, expected_detail):
    existing_printer = _make_existing_printer(**initial)
    session = AsyncMock()
    session.scalar = AsyncMock(return_value=existing_printer)

    with pytest.raises(HTTPException) as exc_info:
        await update_printer(session, 1, FullPrinterUpdateSchema(**payload_kwargs))

    assert exc_info.value.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    assert exc_info.value.detail == expected_detail
    session.commit.assert_not_awaited()


@pytest.mark.asyncio
async def test_update_printer_shared_to_network_checks_ip_uniqueness_and_returns_400():
    existing_printer = _make_existing_printer(connection_type="shared", ip="10.0.0.1", host_name="PC-01")
    conflicting_printer = _make_existing_printer(id=2, connection_type="network", ip="10.0.0.1")
    session = AsyncMock()
    session.scalar = AsyncMock(side_effect=[existing_printer, conflicting_printer])

    with pytest.raises(HTTPException) as exc_info:
        await update_printer(session, 1, FullPrinterUpdateSchema(connection_type=PrinterConnectionType.network))

    assert exc_info.value.status_code == HTTPStatus.BAD_REQUEST
    assert exc_info.value.detail == "The IP is already in use"
    assert session.scalar.await_count == EXPECTED_UPDATE_CONFLICT_SCALAR_COUNT
    assert "FROM printer" in str(session.scalar.call_args_list[1].args[0])
    session.commit.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("initial_forecast", "payload_kwargs", "expected_forecast"),
    [
        (date(2026, 1, 10), {"forecast": date(2026, 2, 20)}, date(2026, 2, 20)),
        (date(2026, 1, 10), {"name": "P2"}, date(2026, 1, 10)),
        (date(2026, 1, 10), {"forecast": None}, None),
    ],
    ids=["update_forecast", "preserve_omitted_forecast", "clear_forecast_none"],
)
async def test_update_printer_forecast_via_fields_set(initial_forecast, payload_kwargs, expected_forecast):
    existing_printer = _make_existing_printer(forecast=initial_forecast)
    session = AsyncMock()
    session.scalar = AsyncMock(return_value=existing_printer)
    payload = FullPrinterUpdateSchema(**payload_kwargs)

    assert ("forecast" in payload.model_fields_set) is ("forecast" in payload_kwargs)

    result = await update_printer(session, 1, payload, redis_client=AsyncMock())

    if expected_forecast is None:
        assert existing_printer.forecast is None
        assert result.forecast is None
    else:
        assert existing_printer.forecast == expected_forecast
        assert result.forecast == expected_forecast
    session.commit.assert_awaited_once()


@pytest.mark.asyncio
async def test_update_printer_adds_status_history_only_when_status_changes():
    existing_printer = _make_existing_printer(status_id=1)
    session = AsyncMock()
    session.add = MagicMock()
    session.scalar = AsyncMock(side_effect=[existing_printer, 2])

    await update_printer(
        session, 1, FullPrinterUpdateSchema(status_id=EXPECTED_NEW_STATUS_ID), redis_client=AsyncMock()
    )

    added_status = [c.args[0] for c in session.add.call_args_list if isinstance(c.args[0], StatusHistory)]
    assert len(added_status) == 1
    assert added_status[0].printer_id == 1
    assert added_status[0].status_id == EXPECTED_NEW_STATUS_ID
    assert added_status[0].date == date.today()

    session_same = AsyncMock()
    session_same.add = MagicMock()
    session_same.scalar = AsyncMock(side_effect=[existing_printer, EXPECTED_NEW_STATUS_ID])

    await update_printer(
        session_same, 1, FullPrinterUpdateSchema(status_id=EXPECTED_NEW_STATUS_ID), redis_client=AsyncMock()
    )
    session_same.add.assert_not_called()


@pytest.mark.asyncio
async def test_refresh_printer_maintenance_info_recovers_from_integrity_error():
    today = date.today()
    nested = AsyncMock()
    nested.__aenter__ = AsyncMock(return_value=None)
    nested.__aexit__ = AsyncMock(return_value=False)

    existing_info = SimpleNamespace(
        last_update=today - timedelta(days=5),
        next_refill=None,
        refill_percentage=0.0,
        next_cleaning=None,
        cleaning_percentage=0.0,
    )
    session = AsyncMock()
    session.add = MagicMock()
    session.begin_nested = MagicMock(return_value=nested)
    session.flush = AsyncMock(side_effect=IntegrityError("stmt", "params", Exception("unique")))
    session.scalars = AsyncMock(
        side_effect=[
            _make_scalars_result([]),
            _make_scalars_result([]),
        ]
    )
    session.scalar = AsyncMock(side_effect=[None, existing_info])

    await refresh_printer_maintenance_info(1, session)

    assert existing_info.last_update == today
    assert existing_info.refill_percentage == EXPECTED_ZERO_PCT
    assert existing_info.cleaning_percentage == EXPECTED_ZERO_PCT
    session.commit.assert_not_awaited()
