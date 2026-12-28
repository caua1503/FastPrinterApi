from datetime import date, timedelta
from http import HTTPStatus
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError

from app.core.scheduler import job_update_all_printers_maintenance
from app.models.history_model import AlertHistory, MaintenanceInfoHistory
from app.models.maintenance_model import PrinterMaintenanceInfo
from app.schemas.filter_schema import FilterBase
from app.schemas.maintenance_schema import MaintenanceBatchUpdateSchema, PrinterMaintenanceForecastSchema
from app.schemas.printer_schema import FullPrinterSchema, FullPrinterUpdateSchema
from app.services.maintenance_service import (
    extract_dates_recharge,
    get_all_printers_maintenance_info,
    get_printer_maintenance_info,
    get_printer_maintenance_info_service,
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
    session.scalar = AsyncMock(side_effect=[None, 1, 1, 1])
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
        ip="10.0.0.1",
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
