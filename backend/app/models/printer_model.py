import secrets
from datetime import date, datetime
from typing import TYPE_CHECKING, List, Optional

from sqlalchemy import CheckConstraint, ForeignKey, Index, String, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base_model import table_registry

if TYPE_CHECKING:
    from app.models.department_model import Department
    from app.models.supply_model import Supply


@table_registry.mapped_as_dataclass
class Status:
    __tablename__ = "status"
    id: Mapped[int] = mapped_column(init=False, primary_key=True, autoincrement=True)
    status: Mapped[str]
    description: Mapped[Optional[str]]
    printers: Mapped[List["Printer"]] = relationship(back_populates="status", init=False)


def generate_qr_token() -> str:
    return secrets.token_urlsafe(9)


@table_registry.mapped_as_dataclass(kw_only=True)
class Printer:
    __tablename__ = "printer"
    __table_args__ = (
        CheckConstraint(
            "connection_type IN ('network', 'shared', 'local')",
            name="ck_printer_connection_type",
        ),
        Index(
            "uq_printer_network_ip",
            "ip",
            unique=True,
            postgresql_where=text("connection_type = 'network' AND ip IS NOT NULL"),
        ),
        Index("ix_printer_lower_brand", text("lower(brand)")),
        Index("ix_printer_lower_model", text("lower(model)")),
        Index("uq_printer_qr_token", "qr_token", unique=True),
    )
    id: Mapped[int] = mapped_column(init=False, primary_key=True, autoincrement=True)
    status_id: Mapped[int] = mapped_column(ForeignKey("status.id"), index=True)
    supply_id: Mapped[int] = mapped_column(ForeignKey("supply.id"))
    name: Mapped[str]
    brand: Mapped[str]
    model: Mapped[str]
    ip: Mapped[Optional[str]] = mapped_column(nullable=True, default=None)
    department_id: Mapped[int] = mapped_column(ForeignKey("departments.id"))
    description: Mapped[Optional[str]]
    forecast: Mapped[Optional[date]]
    last_refill: Mapped[Optional[date]]
    last_maintenance: Mapped[Optional[date]]
    last_check: Mapped[Optional[date]]
    connection_type: Mapped[str] = mapped_column(String(), nullable=False, default="network", server_default="network")
    host_name: Mapped[Optional[str]] = mapped_column(nullable=True, default=None)
    qr_token: Mapped[str] = mapped_column(String(32), nullable=False, default_factory=generate_qr_token)
    created_at: Mapped[datetime] = mapped_column(init=False, server_default=func.now())

    department: Mapped["Department"] = relationship(back_populates="printers", init=False)
    supply: Mapped["Supply"] = relationship(back_populates="printers", init=False)
    status: Mapped["Status"] = relationship(back_populates="printers", init=False)
