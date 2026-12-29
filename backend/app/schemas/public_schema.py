from datetime import date
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field, field_validator


class PublicRequestType(str, Enum):
    recarga = "recarga"
    manutencao = "manutencao"


class PublicPrinterInfoSchema(BaseModel):
    name: str
    brand: str
    model: str
    department_name: str
    status_name: str
    last_refill: Optional[date] = None
    last_maintenance: Optional[date] = None
    last_check: Optional[date] = None


class PublicPrinterRequestSchema(BaseModel):
    request_type: PublicRequestType
    requester_name: str = Field(min_length=2, max_length=100)
    notes: Optional[str] = Field(default=None, max_length=500)

    @field_validator("requester_name", mode="before")
    @classmethod
    def normalize_requester_name(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value

    @field_validator("notes", mode="before")
    @classmethod
    def normalize_notes(cls, value: object) -> object:
        if isinstance(value, str):
            stripped = value.strip()
            return stripped or None
        return value


class PublicPrinterRequestResponseSchema(BaseModel):
    alert_type: str
    printer_name: str
    requester_name: str
    date: date
    message: str
