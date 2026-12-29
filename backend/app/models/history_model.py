from datetime import date, datetime
from typing import Optional

from sqlalchemy import CheckConstraint, ForeignKey, Index, String, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base_model import table_registry


@table_registry.mapped_as_dataclass
class PrinterTrashHistory:
    __tablename__ = "printer_trash_history"  # history of printer trash cleaning
    id: Mapped[int] = mapped_column(init=False, primary_key=True, autoincrement=True)
    printer_id: Mapped[int] = mapped_column(ForeignKey("printer.id"))
    date: Mapped[date]
    description: Mapped[Optional[str]]


@table_registry.mapped_as_dataclass
class StatusHistory:  # history of printer status, in maintenance, refills, when it reached critical etc
    __tablename__ = "status_history"
    id: Mapped[int] = mapped_column(init=False, primary_key=True, autoincrement=True)
    printer_id: Mapped[int] = mapped_column(ForeignKey("printer.id"))
    status_id: Mapped[int] = mapped_column(ForeignKey("status.id"))
    date: Mapped[date]
    description: Mapped[Optional[str]]


@table_registry.mapped_as_dataclass
class MaintenanceHistory:
    __tablename__ = "maintenance_history"
    id: Mapped[int] = mapped_column(init=False, primary_key=True, autoincrement=True)
    printer_id: Mapped[int] = mapped_column(ForeignKey("printer.id"))
    date: Mapped[date]
    event_type: Mapped[str]  # preventive, cleaning, part replacement, repair, supply change
    description: Mapped[Optional[str]]


@table_registry.mapped_as_dataclass
class MaintenanceInfoHistory:
    __tablename__ = "maintenance_info_history"
    id: Mapped[int] = mapped_column(init=False, primary_key=True, autoincrement=True)
    printer_id: Mapped[int] = mapped_column(ForeignKey("printer.id"))
    refill_percentage: Mapped[float]
    cleaning_percentage: Mapped[float]
    created_at: Mapped[datetime] = mapped_column(init=False, server_default=func.now())


@table_registry.mapped_as_dataclass
class RefillHistory:
    __tablename__ = "refill_history"
    __table_args__ = (Index("ix_refill_history_date_id", "date", "id"),)
    id: Mapped[int] = mapped_column(init=False, primary_key=True, autoincrement=True)
    printer_id: Mapped[int] = mapped_column(ForeignKey("printer.id"))
    date: Mapped[date]
    event_type: Mapped[str]  # Refill, Supply Change
    supply_id: Mapped[int] = mapped_column(ForeignKey("supply.id"))
    description: Mapped[Optional[str]]


@table_registry.mapped_as_dataclass
class AlertHistory:
    __tablename__ = "alert_history"
    __table_args__ = (Index("ix_alert_history_date_id", "date", "id"),)
    id: Mapped[int] = mapped_column(init=False, primary_key=True, autoincrement=True)
    printer_id: Mapped[int] = mapped_column(ForeignKey("printer.id"))
    date: Mapped[date]
    alert_type: Mapped[str]
    description: Mapped[Optional[str]]


@table_registry.mapped_as_dataclass(kw_only=True)
class PrinterVisit:
    __tablename__ = "printer_visit"
    __table_args__ = (
        CheckConstraint(
            "supply_level IN ('ok', 'low', 'critical_running', 'empty')",
            name="ck_printer_visit_supply_level",
        ),
        CheckConstraint(
            "planned_action IN ('none', 'recheck', 'refill', 'maintenance')",
            name="ck_printer_visit_planned_action",
        ),
        CheckConstraint(
            "(planned_action = 'none' AND next_action_date IS NULL) "
            "OR (planned_action <> 'none' AND next_action_date IS NOT NULL)",
            name="ck_printer_visit_planned_action_date",
        ),
        CheckConstraint(
            "resolved_reason IS NULL OR resolved_reason IN ('manual', 'new_visit', 'refill', 'maintenance')",
            name="ck_printer_visit_resolved_reason",
        ),
        Index("ix_printer_visit_printer_date_id", "printer_id", "visit_date", "id"),
        Index(
            "ix_printer_visit_open_action_date",
            "next_action_date",
            "printer_id",
            postgresql_where=text("planned_action <> 'none' AND resolved_at IS NULL"),
        ),
        Index(
            "uq_printer_visit_one_open_per_printer",
            "printer_id",
            unique=True,
            postgresql_where=text("planned_action <> 'none' AND resolved_at IS NULL"),
        ),
    )
    id: Mapped[int] = mapped_column(init=False, primary_key=True, autoincrement=True)
    printer_id: Mapped[int] = mapped_column(ForeignKey("printer.id"), nullable=False)
    user_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, default=None
    )
    visit_date: Mapped[date] = mapped_column(nullable=False)
    supply_level: Mapped[str] = mapped_column(String(), nullable=False)
    planned_action: Mapped[str] = mapped_column(String(), nullable=False, default="none", server_default="none")
    next_action_date: Mapped[Optional[date]] = mapped_column(nullable=True, default=None)
    notes: Mapped[Optional[str]] = mapped_column(nullable=True, default=None)
    resolved_at: Mapped[Optional[datetime]] = mapped_column(nullable=True, default=None)
    resolved_reason: Mapped[Optional[str]] = mapped_column(String(), nullable=True, default=None)
    alerted_at: Mapped[Optional[datetime]] = mapped_column(nullable=True, default=None)
    created_at: Mapped[datetime] = mapped_column(nullable=False, init=False, server_default=func.now())
