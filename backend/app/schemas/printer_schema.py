from datetime import date
from enum import Enum
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, field_validator, model_validator


class PrinterConnectionType(str, Enum):
    network = "network"
    shared = "shared"
    local = "local"


def _normalize_optional_str(value: object) -> object:
    if isinstance(value, str):
        stripped = value.strip()
        return stripped or None
    return value


def _normalize_text_field(value: object) -> object:
    if isinstance(value, str):
        return " ".join(value.strip().split())
    return value


class SupplyIdSchema(BaseModel):
    id: int = 1
    name: str


class StatusIdSchema(BaseModel):
    id: int = 1
    name: str


class DepartmentIdSchema(BaseModel):
    id: int = 1
    name: str


class PrinterSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    name: str
    model: str
    connection_type: PrinterConnectionType = PrinterConnectionType.network
    ip: Optional[str] = None
    host_name: Optional[str] = None
    brand: str


class PrinterSchemaDB(PrinterSchema):
    id: int


class FullPrinterSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    supply_id: int = 1
    status_id: int = 1
    department_id: int = 1
    name: str
    brand: str
    model: str
    connection_type: PrinterConnectionType = PrinterConnectionType.network
    ip: Optional[str] = None
    host_name: Optional[str] = None
    description: Optional[str] = None
    forecast: Optional[date] = None
    last_refill: Optional[date] = None
    last_maintenance: Optional[date] = None
    last_check: Optional[date] = None

    @field_validator("brand", "model", mode="before")
    @classmethod
    def normalize_brand_and_model(cls, value: object) -> object:
        normalized = _normalize_text_field(value)
        if isinstance(normalized, str) and not normalized:
            raise ValueError("Field cannot be empty")
        return normalized

    @field_validator("ip", "host_name", mode="before")
    @classmethod
    def normalize_connection_fields(cls, value: object) -> object:
        return _normalize_optional_str(value)

    @model_validator(mode="after")
    def validate_connection_fields(self) -> "FullPrinterSchema":
        if self.connection_type == PrinterConnectionType.network and not self.ip:
            raise ValueError("IP is required for network printers")
        if self.connection_type == PrinterConnectionType.shared and not (self.ip or self.host_name):
            raise ValueError("IP or host_name is required for shared printers")
        return self


class FullPrinterSchemaDB(BaseModel):
    # FullPrintSchemaDB was previously an extension of FullPrintSchema,
    # like this: (FullPrinterSchemaDB(FullPrinterSchema)), but for json aesthetics it was duplicated
    model_config = ConfigDict(from_attributes=True)
    id: int
    supply_id: int = 1
    status_id: int = 1
    department_id: int = 1
    name: str
    brand: str
    model: str
    connection_type: PrinterConnectionType
    ip: Optional[str] = None
    host_name: Optional[str] = None
    qr_token: str
    description: Optional[str] = None
    forecast: Optional[date] = None
    last_refill: Optional[date] = None
    last_maintenance: Optional[date] = None
    last_check: Optional[date] = None


class PrinterQrTokenSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    qr_token: str


class PrinterPendingVisitSummarySchema(BaseModel):
    id: int
    visit_date: date
    supply_level: str
    planned_action: str
    next_action_date: date


class FullPrinterPublicSchema(FullPrinterSchemaDB):
    supply_id: SupplyIdSchema  # type: ignore
    status_id: StatusIdSchema  # type: ignore
    department_id: DepartmentIdSchema  # type: ignore
    pending_visit: Optional[PrinterPendingVisitSummarySchema] = None
    effective_next_refill: Optional[date] = None
    forecast_source: Optional[Literal["visit", "system", "manual"]] = None
    is_forecast_reliable: bool = False


class ListFullPrinterPublicSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    total: int
    count: int
    printers: List[FullPrinterPublicSchema]


class FullPrinterUpdateSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    supply_id: Optional[int] = None
    status_id: Optional[int] = None
    department_id: Optional[int] = None
    name: Optional[str] = None
    brand: Optional[str] = None
    model: Optional[str] = None
    connection_type: Optional[PrinterConnectionType] = None
    ip: Optional[str] = None
    host_name: Optional[str] = None
    description: Optional[str] = None
    forecast: Optional[date] = None
    last_refill: Optional[date] = None
    last_maintenance: Optional[date] = None
    last_check: Optional[date] = None

    @field_validator("brand", "model", mode="before")
    @classmethod
    def normalize_brand_and_model(cls, value: object) -> object:
        if value is None:
            return None
        normalized = _normalize_text_field(value)
        if isinstance(normalized, str) and not normalized:
            raise ValueError("Field cannot be empty")
        return normalized

    @field_validator("ip", "host_name", mode="before")
    @classmethod
    def normalize_connection_fields(cls, value: object) -> object:
        return _normalize_optional_str(value)


class BrandSuggestionSchema(BaseModel):
    value: str
    count: int


class ModelSuggestionSchema(BaseModel):
    value: str
    brand: str
    count: int


class NameSuggestionSchema(BaseModel):
    value: str
    brand: str
    model: str


class PrinterSuggestionsSchema(BaseModel):
    brands: List[BrandSuggestionSchema]
    models: List[ModelSuggestionSchema]
    names: List[NameSuggestionSchema]
