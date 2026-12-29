from datetime import date
from typing import Literal, Optional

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


class DashboardPendingVisitSchema(BaseModel):
    id: int
    printer_id: int
    printer_name: str
    department_name: str
    visit_date: date
    supply_level: str
    planned_action: str
    next_action_date: date


class DashboardRefillWarningSchema(BaseModel):
    printer_id: int
    printer_name: str
    department_name: str
    estimated_date: date
    forecast_source: Literal["system", "manual"]


class DashboardSummarySchema(BaseModel):
    total_printers: int
    printers_by_status: list[DashboardStatusCountSchema]
    recent_refills: list[DashboardRecentRefillSchema]
    recent_alerts: list[DashboardRecentAlertSchema]
    upcoming_visits: list[DashboardPendingVisitSchema] = []
    overdue_visits_count: int = 0
    upcoming_refill_warnings: list[DashboardRefillWarningSchema] = []
