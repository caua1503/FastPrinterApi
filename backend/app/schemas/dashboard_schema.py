from datetime import date
from typing import Optional

from pydantic import BaseModel


class DashboardStatusCountSchema(BaseModel):
    status_id: int
    status: str
    count: int


class DashboardRecentRefillSchema(BaseModel):
    id: int
    printer_id: int
    printer_name: str
    date: date
    event_type: str
    supply_type: str
    supply_name: str


class DashboardRecentAlertSchema(BaseModel):
    id: int
    printer_id: int
    printer_name: str
    date: date
    alert_type: str
    description: Optional[str]


class DashboardSummarySchema(BaseModel):
    total_printers: int
    printers_by_status: list[DashboardStatusCountSchema]
    recent_refills: list[DashboardRecentRefillSchema]
    recent_alerts: list[DashboardRecentAlertSchema]
