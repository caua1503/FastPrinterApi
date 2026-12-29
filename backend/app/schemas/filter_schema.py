from datetime import date, timedelta
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field


class OrderBy(str, Enum):
    asc = "asc"
    desc = "desc"


class OrderByField(str, Enum):
    date = "date"


class OrderByFieldPrinter(str, Enum):
    created_at = "created_at"
    forecast = "forecast"
    last_refill = "last_refill"
    last_maintenance = "last_maintenance"
    last_check = "last_check"


class FilterBase(BaseModel):
    limit: int = Field(default=10, ge=1, le=100)
    offset: int = Field(default=0, ge=0)


class FilterBase2(FilterBase):
    time_start: Optional[date] = Field(default_factory=lambda: date.today() - timedelta(days=7))
    time_end: Optional[date] = Field(default_factory=date.today)


class FilterPrinterDefault(FilterBase):
    status_id: Optional[int] = Field(default=None)
    supply_id: Optional[int] = Field(default=None)
    department_id: Optional[int] = Field(default=None)
    brand: Optional[str] = Field(default=None)
    model: Optional[str] = Field(default=None)
    search: Optional[str] = Field(default=None)
    order_by: Optional[OrderBy] = Field(default=OrderBy.desc)
    order_by_field: Optional[OrderByFieldPrinter] = Field(default=OrderByFieldPrinter.created_at)


class FilterPrinter(FilterPrinterDefault):
    printer_id: Optional[int] = Field(default=None)


class FilterPrinterHistory(FilterBase2):
    printer_id: Optional[int] = Field(default=None)
    order_by: Optional[OrderBy] = Field(default=OrderBy.desc)


class FilterPrinterVisit(FilterBase):
    printer_id: Optional[int] = Field(default=None)
    only_open: Optional[bool] = Field(default=None)
    due_until: Optional[date] = Field(default=None)
    time_start: Optional[date] = Field(default=None)
    time_end: Optional[date] = Field(default=None)
    order_by: Optional[OrderBy] = Field(default=OrderBy.desc)
