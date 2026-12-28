from datetime import date
from http import HTTPStatus

import pytest
from sqlalchemy.exc import IntegrityError

from app.models import Printer, PrinterMaintenanceInfo

NONEXISTENT_ID = 99999


@pytest.mark.asyncio
async def test_get_printers_guest(client, guest_token):
    response = client.get("/api/v1/printer/", headers={"Authorization": f"Bearer {guest_token}"})
    assert response.status_code == HTTPStatus.FORBIDDEN


@pytest.mark.asyncio
async def test_get_printers(client, member_token):
    response = client.get("/api/v1/printer/", headers={"Authorization": f"Bearer {member_token}"})
    response_json = response.json()
    assert response.status_code == HTTPStatus.OK
    assert response_json["total"] == 0
    assert response_json["count"] == 0
    assert response_json["printers"] == []


@pytest.mark.asyncio
async def test_get_printers_with_printers(client, printer: Printer, member_token):
    response = client.get("/api/v1/printer/", headers={"Authorization": f"Bearer {member_token}"})
    response_json = response.json()
    assert response.status_code == HTTPStatus.OK
    assert response_json["total"] == 1
    assert response_json["count"] == 1
    assert response_json["printers"][0]["id"] == printer.id
    assert response_json["printers"][0]["name"] == printer.name
    assert response_json["printers"][0]["brand"] == printer.brand
    assert response_json["printers"][0]["model"] == printer.model
    assert response_json["printers"][0]["ip"] == printer.ip
    assert response_json["printers"][0]["department_id"]["id"] == printer.department_id
    assert response_json["printers"][0]["supply_id"]["id"] == printer.supply_id
    assert response_json["printers"][0]["status_id"]["id"] == printer.status_id


@pytest.mark.asyncio
async def test_get_printer_by_id(client, printer: Printer, member_token):
    response = client.get(f"/api/v1/printer/{printer.id}", headers={"Authorization": f"Bearer {member_token}"})
    response_json = response.json()
    assert response.status_code == HTTPStatus.OK
    assert response_json["name"] == printer.name
    assert response_json["brand"] == printer.brand
    assert response_json["model"] == printer.model
    assert response_json["ip"] == printer.ip
    assert response_json["department_id"]["id"] == printer.department_id
    assert response_json["supply_id"]["id"] == printer.supply_id
    assert response_json["status_id"]["id"] == printer.status_id
    assert response_json["description"] == printer.description
    assert response_json["forecast"] == printer.forecast.strftime("%Y-%m-%d") if printer.forecast else None
    assert response_json["last_refill"] == printer.last_refill.strftime("%Y-%m-%d") if printer.last_refill else None
    assert (
        response_json["last_maintenance"] == printer.last_maintenance.strftime("%Y-%m-%d")
        if printer.last_maintenance
        else None
    )
    assert response_json["last_check"] == printer.last_check.strftime("%Y-%m-%d") if printer.last_check else None


@pytest.mark.asyncio
async def test_create_printer(client, status, supply, department, member_token):
    data = {
        "name": "Printer 1",
        "brand": "Brand 1",
        "model": "Model 1",
        "ip": "192.168.1.1",
        "department_id": department.id,
        "supply_id": supply.id,
        "status_id": status.id,
        "description": "Description 1",
        "forecast": "2025-01-01",
        "last_refill": "2025-01-01",
        "last_maintenance": "2025-01-01",
        "last_check": "2025-01-01",
    }
    response = client.post("/api/v1/printer/", json=data, headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.CREATED
    assert response.json()["name"] == data["name"]
    assert response.json()["brand"] == data["brand"]
    assert response.json()["model"] == data["model"]
    assert response.json()["ip"] == data["ip"]
    assert response.json()["department_id"] == data["department_id"]
    assert response.json()["supply_id"] == data["supply_id"]
    assert response.json()["status_id"] == data["status_id"]


@pytest.mark.asyncio
async def test_create_printer_with_ip_already_exists(client, printer: Printer, member_token):
    data = {
        "name": "Printer 1",
        "brand": "Brand 1",
        "model": "Model 1",
        "ip": printer.ip,
        "department_id": 1,
        "supply_id": 1,
        "status_id": 1,
        "description": "Description 1",
        "forecast": "2025-01-01",
        "last_refill": "2025-01-01",
        "last_maintenance": "2025-01-01",
        "last_check": "2025-01-01",
    }
    response = client.post("/api/v1/printer/", json=data, headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.BAD_REQUEST


@pytest.mark.asyncio
async def test_update_printer(client, printer: Printer, status, supply, department, member_token):  # noqa: PLR0917, PLR0913
    data = {
        "name": "Printer 1",
        "brand": "Brand 1",
        "model": "Model 1",
        "ip": "192.168.1.1",
        "department_id": department.id,
        "supply_id": supply.id,
        "status_id": status.id,
        "description": "Description 1",
        "forecast": "2025-01-02",
        "last_refill": "2025-01-02",
        "last_maintenance": "2025-01-02",
        "last_check": "2025-01-02",
    }
    response = client.put(
        f"/api/v1/printer/{printer.id}", json=data, headers={"Authorization": f"Bearer {member_token}"}
    )
    assert response.status_code == HTTPStatus.OK
    assert response.json()["forecast"] == "2025-01-02"
    assert response.json()["last_refill"] == "2025-01-02"
    assert response.json()["last_maintenance"] == "2025-01-02"
    assert response.json()["last_check"] == "2025-01-02"


@pytest.mark.asyncio
async def test_update_printer_with_ip_already_exists(client, printer: Printer, printer2: Printer, member_token):
    data = {
        "name": "Printer 1",
        "brand": "Brand 1",
        "model": "Model 1",
        "ip": printer.ip,
        "department_id": printer.department_id,
        "supply_id": printer.supply_id,
        "status_id": printer.status_id,
        "description": "Description 1",
        "forecast": "2025-01-01",
        "last_refill": "2025-01-01",
        "last_maintenance": "2025-01-01",
        "last_check": "2025-01-01",
    }
    response = client.put(
        f"/api/v1/printer/{printer2.id}", json=data, headers={"Authorization": f"Bearer {member_token}"}
    )
    assert response.status_code == HTTPStatus.BAD_REQUEST


@pytest.mark.asyncio
async def test_delete_printer(client, member_token):
    response = client.delete("/api/v1/printer/1", headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.NOT_FOUND


@pytest.mark.asyncio
async def test_delete_printer_with_printer_error(client, printer: Printer, member_token):
    response = client.delete(f"/api/v1/printer/{printer.id}", headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.NO_CONTENT


@pytest.mark.asyncio
async def test_get_printers_by_department_id(client, printer: Printer, member_token):
    response = client.get(
        f"/api/v1/printer/?department_id={printer.department_id}", headers={"Authorization": f"Bearer {member_token}"}
    )
    response_json = response.json()
    print(response_json)
    assert response.status_code == HTTPStatus.OK
    assert response_json["total"] == 1
    assert response_json["count"] == 1
    assert response_json["printers"][0]["id"] == printer.id
    assert response_json["printers"][0]["name"] == printer.name
    assert response_json["printers"][0]["brand"] == printer.brand
    assert response_json["printers"][0]["model"] == printer.model
    assert response_json["printers"][0]["ip"] == printer.ip
    assert response_json["printers"][0]["department_id"]["id"] == printer.department_id
    assert response_json["printers"][0]["supply_id"]["id"] == printer.supply_id
    assert response_json["printers"][0]["status_id"]["id"] == printer.status_id


@pytest.mark.asyncio
async def test_get_printers_by_supply_id(client, printer: Printer, member_token):
    response = client.get(
        f"/api/v1/printer/?supply_id={printer.supply_id}", headers={"Authorization": f"Bearer {member_token}"}
    )
    response_json = response.json()
    print(response_json)
    assert response.status_code == HTTPStatus.OK
    assert response_json["total"] == 1
    assert response_json["count"] == 1
    assert response_json["printers"][0]["id"] == printer.id
    assert response_json["printers"][0]["name"] == printer.name
    assert response_json["printers"][0]["brand"] == printer.brand
    assert response_json["printers"][0]["model"] == printer.model
    assert response_json["printers"][0]["ip"] == printer.ip
    assert response_json["printers"][0]["supply_id"]["id"] == printer.supply_id


@pytest.mark.asyncio
async def test_get_printers_by_status_id(client, printer: Printer, member_token):
    response = client.get(
        f"/api/v1/printer/?status_id={printer.status_id}", headers={"Authorization": f"Bearer {member_token}"}
    )
    response_json = response.json()
    print(response_json)
    assert response.status_code == HTTPStatus.OK
    assert response_json["total"] == 1
    assert response_json["count"] == 1
    assert response_json["printers"][0]["id"] == printer.id
    assert response_json["printers"][0]["name"] == printer.name
    assert response_json["printers"][0]["brand"] == printer.brand
    assert response_json["printers"][0]["model"] == printer.model
    assert response_json["printers"][0]["ip"] == printer.ip
    assert response_json["printers"][0]["status_id"]["id"] == printer.status_id


@pytest.mark.asyncio
async def test_get_printers_by_multiple_filters(client, printer: Printer, member_token):
    url = (
        f"/api/v1/printer/?department_id={printer.department_id}"
        f"&supply_id={printer.supply_id}"
        f"&status_id={printer.status_id}"
    )
    response = client.get(url, headers={"Authorization": f"Bearer {member_token}"})
    response_json = response.json()
    assert response.status_code == HTTPStatus.OK
    assert response_json["total"] == 1
    assert response_json["count"] == 1
    assert len(response_json["printers"]) == 1
    printer_json = response_json["printers"][0]
    assert printer_json["id"] == printer.id
    assert printer_json["department_id"]["id"] == printer.department_id
    assert printer_json["supply_id"]["id"] == printer.supply_id
    assert printer_json["status_id"]["id"] == printer.status_id


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("fk_field", "expected_detail"),
    [
        ("department_id", "Department not found"),
        ("status_id", "Status not found"),
        ("supply_id", "Supply not found"),
    ],
)
async def test_create_printer_with_nonexistent_fk_returns_404(
    client, printer: Printer, member_token, fk_field, expected_detail
):
    data = {
        "name": "Printer FK",
        "brand": "Brand 1",
        "model": "Model 1",
        "ip": "192.168.1.99",
        "department_id": printer.department_id,
        "supply_id": printer.supply_id,
        "status_id": printer.status_id,
        "description": "Description 1",
    }
    data[fk_field] = NONEXISTENT_ID
    response = client.post("/api/v1/printer/", json=data, headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.NOT_FOUND
    assert response.json()["detail"] == expected_detail


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("fk_field", "expected_detail"),
    [
        ("department_id", "Department not found"),
        ("status_id", "Status not found"),
        ("supply_id", "Supply not found"),
    ],
)
async def test_update_printer_with_nonexistent_fk_returns_404(
    client, printer: Printer, member_token, fk_field, expected_detail
):
    response = client.put(
        f"/api/v1/printer/{printer.id}",
        json={fk_field: NONEXISTENT_ID},
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert response.status_code == HTTPStatus.NOT_FOUND
    assert response.json()["detail"] == expected_detail


@pytest.mark.asyncio
async def test_delete_printer_with_linked_history_returns_409(client, session, printer: Printer, member_token):
    session.add(
        PrinterMaintenanceInfo(
            printer_id=printer.id,
            last_update=date.today(),
            next_refill=None,
            next_cleaning=None,
            refill_percentage=0.0,
            cleaning_percentage=0.0,
        )
    )
    await session.commit()

    response = client.delete(f"/api/v1/printer/{printer.id}", headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.CONFLICT
    assert response.json()["detail"] == "Printer has linked history records and cannot be deleted"


def _printer_payload(department_id: int, supply_id: int, status_id: int, **overrides) -> dict:
    payload = {
        "name": "Printer Test",
        "brand": "Brand 1",
        "model": "Model 1",
        "department_id": department_id,
        "supply_id": supply_id,
        "status_id": status_id,
    }
    payload.update(overrides)
    return payload


@pytest.mark.asyncio
@pytest.mark.parametrize("ip_override", [{}, {"ip": None}, {"ip": ""}, {"ip": "   "}])
async def test_create_network_printer_without_ip_returns_422(  # noqa: PLR0917, PLR0913
    client, status, supply, department, member_token, ip_override
):
    data = _printer_payload(department.id, supply.id, status.id, connection_type="network", **ip_override)
    response = client.post("/api/v1/printer/", json=data, headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    assert any("IP is required for network printers" in err["msg"] for err in response.json()["detail"])


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("overrides", "expected_ip", "expected_host_name"),
    [
        ({"host_name": "  PC-RECEP-01  "}, None, "PC-RECEP-01"),
        ({"ip": "  192.168.1.50  "}, "192.168.1.50", None),
        ({"ip": "192.168.1.51", "host_name": "PC-FIN-02"}, "192.168.1.51", "PC-FIN-02"),
    ],
)
async def test_create_shared_printer(  # noqa: PLR0917, PLR0913
    client, status, supply, department, member_token, overrides, expected_ip, expected_host_name
):
    data = _printer_payload(department.id, supply.id, status.id, connection_type="shared", **overrides)
    response = client.post("/api/v1/printer/", json=data, headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.CREATED
    response_json = response.json()
    assert response_json["connection_type"] == "shared"
    assert response_json["ip"] == expected_ip
    assert response_json["host_name"] == expected_host_name


@pytest.mark.asyncio
async def test_create_shared_printers_with_same_ip_returns_201(client, printer: Printer, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    for idx in ("A", "B"):
        data = _printer_payload(
            printer.department_id,
            printer.supply_id,
            printer.status_id,
            name=f"Shared {idx}",
            connection_type="shared",
            ip=printer.ip,
        )
        response = client.post("/api/v1/printer/", json=data, headers=headers)
        assert response.status_code == HTTPStatus.CREATED
        assert response.json()["connection_type"] == "shared"
        assert response.json()["ip"] == printer.ip


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "overrides",
    [{}, {"ip": "", "host_name": ""}, {"ip": "   ", "host_name": "   "}],
)
async def test_create_shared_printer_without_ip_or_host_name_returns_422(  # noqa: PLR0917, PLR0913
    client, status, supply, department, member_token, overrides
):
    data = _printer_payload(department.id, supply.id, status.id, connection_type="shared", **overrides)
    response = client.post("/api/v1/printer/", json=data, headers={"Authorization": f"Bearer {member_token}"})
    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    assert any("IP or host_name is required for shared printers" in err["msg"] for err in response.json()["detail"])


@pytest.mark.asyncio
async def test_create_and_get_local_printers(client, status, supply, department, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    created_ids = []
    for idx in ("1", "2"):
        data = _printer_payload(
            department.id,
            supply.id,
            status.id,
            name=f"Local {idx}",
            connection_type="local",
        )
        response = client.post("/api/v1/printer/", json=data, headers=headers)
        assert response.status_code == HTTPStatus.CREATED
        response_json = response.json()
        assert response_json["connection_type"] == "local"
        assert response_json["ip"] is None
        assert response_json["host_name"] is None
        created_ids.append(response_json["id"])

    list_response = client.get("/api/v1/printer/", headers=headers)
    assert list_response.status_code == HTTPStatus.OK
    list_json = list_response.json()
    assert list_json["total"] == len(created_ids)
    assert list_json["count"] == len(created_ids)
    assert {item["id"] for item in list_json["printers"]} == set(created_ids)
    for item in list_json["printers"]:
        assert item["connection_type"] == "local"
        assert item["ip"] is None
        assert item["host_name"] is None

    detail_response = client.get(f"/api/v1/printer/{created_ids[0]}", headers=headers)
    assert detail_response.status_code == HTTPStatus.OK
    detail_json = detail_response.json()
    assert detail_json["connection_type"] == "local"
    assert detail_json["ip"] is None
    assert detail_json["host_name"] is None


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("create_overrides", "clear_ip"),
    [
        ({"connection_type": "local", "ip": "192.168.1.60"}, None),
        ({"connection_type": "local", "ip": "192.168.1.61"}, ""),
        ({"connection_type": "local", "ip": "192.168.1.64"}, "   "),
        ({"connection_type": "shared", "ip": "192.168.1.62", "host_name": "PC-SHARED-1"}, None),
        ({"connection_type": "shared", "ip": "192.168.1.63", "host_name": "PC-SHARED-2"}, ""),
    ],
)
async def test_update_printer_clears_ip(  # noqa: PLR0917, PLR0913
    client, status, supply, department, member_token, create_overrides, clear_ip
):
    headers = {"Authorization": f"Bearer {member_token}"}
    data = _printer_payload(department.id, supply.id, status.id, **create_overrides)
    created = client.post("/api/v1/printer/", json=data, headers=headers)
    assert created.status_code == HTTPStatus.CREATED

    response = client.put(
        f"/api/v1/printer/{created.json()['id']}",
        json={"ip": clear_ip},
        headers=headers,
    )
    assert response.status_code == HTTPStatus.OK
    response_json = response.json()
    assert response_json["ip"] is None
    assert response_json["connection_type"] == create_overrides["connection_type"]
    assert response_json["host_name"] == create_overrides.get("host_name")


@pytest.mark.asyncio
async def test_update_local_printer_to_network_without_ip_returns_422(client, status, supply, department, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    data = _printer_payload(department.id, supply.id, status.id, connection_type="local")
    created = client.post("/api/v1/printer/", json=data, headers=headers)
    assert created.status_code == HTTPStatus.CREATED

    response = client.put(
        f"/api/v1/printer/{created.json()['id']}",
        json={"connection_type": "network"},
        headers=headers,
    )
    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    assert response.json()["detail"] == "IP is required for network printers"


@pytest.mark.asyncio
async def test_update_shared_printer_to_network_with_conflicting_ip_returns_400(client, printer: Printer, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    data = _printer_payload(
        printer.department_id,
        printer.supply_id,
        printer.status_id,
        name="Shared Conflict",
        connection_type="shared",
        ip=printer.ip,
    )
    created = client.post("/api/v1/printer/", json=data, headers=headers)
    assert created.status_code == HTTPStatus.CREATED

    response = client.put(
        f"/api/v1/printer/{created.json()['id']}",
        json={"connection_type": "network"},
        headers=headers,
    )
    assert response.status_code == HTTPStatus.BAD_REQUEST
    assert response.json()["detail"] == "The IP is already in use"


@pytest.mark.asyncio
async def test_update_shared_printer_clears_host_name_when_ip_present(client, status, supply, department, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    data = _printer_payload(
        department.id,
        supply.id,
        status.id,
        connection_type="shared",
        ip="192.168.1.70",
        host_name="PC-70",
    )
    created = client.post("/api/v1/printer/", json=data, headers=headers)
    assert created.status_code == HTTPStatus.CREATED

    response = client.put(
        f"/api/v1/printer/{created.json()['id']}",
        json={"host_name": "   "},
        headers=headers,
    )
    assert response.status_code == HTTPStatus.OK
    response_json = response.json()
    assert response_json["host_name"] is None
    assert response_json["ip"] == "192.168.1.70"
    assert response_json["connection_type"] == "shared"


@pytest.mark.asyncio
async def test_update_shared_printer_clears_only_ip_returns_422(client, status, supply, department, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    data = _printer_payload(
        department.id,
        supply.id,
        status.id,
        connection_type="shared",
        ip="192.168.1.71",
    )
    created = client.post("/api/v1/printer/", json=data, headers=headers)
    assert created.status_code == HTTPStatus.CREATED

    response = client.put(
        f"/api/v1/printer/{created.json()['id']}",
        json={"ip": ""},
        headers=headers,
    )
    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    assert response.json()["detail"] == "IP or host_name is required for shared printers"


@pytest.mark.asyncio
async def test_update_printer_allowed_mode_transitions_and_strip(client, printer: Printer, member_token):
    headers = {"Authorization": f"Bearer {member_token}"}
    shared = client.post(
        "/api/v1/printer/",
        json=_printer_payload(
            printer.department_id,
            printer.supply_id,
            printer.status_id,
            name="Shared Free",
            connection_type="shared",
            ip="192.168.1.80",
        ),
        headers=headers,
    )
    assert shared.status_code == HTTPStatus.CREATED
    shared_id = shared.json()["id"]

    to_network = client.put(
        f"/api/v1/printer/{shared_id}",
        json={"connection_type": "network", "host_name": "  PC-80  "},
        headers=headers,
    )
    assert to_network.status_code == HTTPStatus.OK
    assert to_network.json()["connection_type"] == "network"
    assert to_network.json()["ip"] == "192.168.1.80"
    assert to_network.json()["host_name"] == "PC-80"

    to_shared_dup_ip = client.put(
        f"/api/v1/printer/{shared_id}",
        json={"connection_type": "shared", "ip": f"  {printer.ip}  "},
        headers=headers,
    )
    assert to_shared_dup_ip.status_code == HTTPStatus.OK
    assert to_shared_dup_ip.json()["connection_type"] == "shared"
    assert to_shared_dup_ip.json()["ip"] == printer.ip

    keep_shared = client.put(
        f"/api/v1/printer/{shared_id}",
        json={"name": "Shared Updated"},
        headers=headers,
    )
    assert keep_shared.status_code == HTTPStatus.OK
    assert keep_shared.json()["connection_type"] == "shared"
    assert keep_shared.json()["ip"] == printer.ip


@pytest.mark.asyncio
async def test_printer_db_constraints_enforce_connection_type_and_network_ip(session, printer: Printer):
    status_id = printer.status_id
    supply_id = printer.supply_id
    department_id = printer.department_id
    existing_ip = printer.ip

    invalid_type = Printer(
        name="Invalid Mode",
        brand="Brand 1",
        model="Model 1",
        status_id=status_id,
        supply_id=supply_id,
        department_id=department_id,
        connection_type="invalid",
        ip="192.168.1.90",
        description=None,
        forecast=None,
        last_refill=None,
        last_maintenance=None,
        last_check=None,
    )
    session.add(invalid_type)
    with pytest.raises(IntegrityError):
        await session.flush()
    await session.rollback()

    duplicate_network = Printer(
        name="Duplicate Network",
        brand="Brand 1",
        model="Model 1",
        status_id=status_id,
        supply_id=supply_id,
        department_id=department_id,
        connection_type="network",
        ip=existing_ip,
        description=None,
        forecast=None,
        last_refill=None,
        last_maintenance=None,
        last_check=None,
    )
    session.add(duplicate_network)
    with pytest.raises(IntegrityError):
        await session.flush()
    await session.rollback()
