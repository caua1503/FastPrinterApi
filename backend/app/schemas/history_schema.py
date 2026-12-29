from datetime import date, datetime
from enum import Enum
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class VisitSupplyLevel(str, Enum):
    ok = "ok"
    low = "low"
    critical_running = "critical_running"
    empty = "empty"


class VisitPlannedAction(str, Enum):
    none = "none"
    recheck = "recheck"
    refill = "refill"
    maintenance = "maintenance"


class VisitResolvedReason(str, Enum):
    manual = "manual"
    new_visit = "new_visit"
    refill = "refill"
    maintenance = "maintenance"


def _normalize_optional_notes(value: object) -> object:
    if isinstance(value, str):
        stripped = value.strip()
        return stripped or None
    return value


class RefillHistorySchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    printer_id: int
    date: date
    event_type: str
    supply_id: int
    description: Optional[str]


class MaintenanceHistorySchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    printer_id: int
    date: date
    event_type: str
    description: Optional[str]


class PrinterTrashHistorySchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    printer_id: int
    date: date
    description: Optional[str]


class AlertHistorySchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    printer_id: int
    date: date
    alert_type: str
    description: Optional[str]


class StatusHistorySchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    printer_id: int
    status_id: int
    date: date
    description: Optional[str] = None


class RefillHistorySchemaDB(RefillHistorySchema):
    id: int


class MaintenanceHistorySchemaDB(MaintenanceHistorySchema):
    id: int


class PrinterTrashHistorySchemaDB(PrinterTrashHistorySchema):
    id: int


class AlertHistorySchemaDB(AlertHistorySchema):
    id: int


class StatusHistorySchemaDB(StatusHistorySchema):
    id: int


class ListRefillHistorySchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    total: int
    count: int
    historys: List[RefillHistorySchemaDB]


class ListMaintenanceHistorySchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    total: int
    count: int
    historys: List[MaintenanceHistorySchemaDB]


class ListStatusHistorySchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    total: int
    count: int
    historys: List[StatusHistorySchemaDB]


class ListAlertHistorySchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    total: int
    count: int
    historys: List[AlertHistorySchemaDB]


class ListPrinterTrashHistorySchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    total: int
    count: int
    historys: List[PrinterTrashHistorySchemaDB]


class PrinterVisitCreateSchema(BaseModel):
    printer_id: int
    visit_date: date = Field(default_factory=date.today)
    supply_level: VisitSupplyLevel
    planned_action: VisitPlannedAction = VisitPlannedAction.none
    next_action_date: Optional[date] = None
    notes: Optional[str] = None
    estimated_refill_date: Optional[date] = None

    @field_validator("notes", mode="before")
    @classmethod
    def normalize_notes(cls, value: object) -> object:
        return _normalize_optional_notes(value)

    @model_validator(mode="after")
    def validate_planned_action_date(self) -> "PrinterVisitCreateSchema":
        if self.planned_action == VisitPlannedAction.none:
            if self.next_action_date is not None:
                raise ValueError("next_action_date must be null when planned_action is none")
        else:
            if self.next_action_date is None:
                raise ValueError("next_action_date is required when planned_action is not none")
            if self.next_action_date < self.visit_date:
                raise ValueError("next_action_date cannot be earlier than visit_date")
        return self


class PrinterVisitUpdateSchema(BaseModel):
    visit_date: Optional[date] = None
    supply_level: Optional[VisitSupplyLevel] = None
    planned_action: Optional[VisitPlannedAction] = None
    next_action_date: Optional[date] = None
    notes: Optional[str] = None

    @field_validator("notes", mode="before")
    @classmethod
    def normalize_notes(cls, value: object) -> object:
        return _normalize_optional_notes(value)


class PrinterVisitSchemaDB(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    printer_id: int
    user_id: Optional[int] = None
    visit_date: date
    supply_level: VisitSupplyLevel
    planned_action: VisitPlannedAction
    next_action_date: Optional[date] = None
    notes: Optional[str] = None
    resolved_at: Optional[datetime] = None
    resolved_reason: Optional[VisitResolvedReason] = None
    alerted_at: Optional[datetime] = None
    created_at: datetime


class ListPrinterVisitSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    total: int
    visits: list[PrinterVisitSchemaDB]
