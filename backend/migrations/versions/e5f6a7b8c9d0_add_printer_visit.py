"""add printer visit

Revision ID: e5f6a7b8c9d0
Revises: d4e5f6a7b8c9
Create Date: 2026-12-28 20:55:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "e5f6a7b8c9d0"
down_revision: Union[str, None] = "d4e5f6a7b8c9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "printer_visit",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("printer_id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("visit_date", sa.Date(), nullable=False),
        sa.Column("supply_level", sa.String(), nullable=False),
        sa.Column("planned_action", sa.String(), nullable=False, server_default="none"),
        sa.Column("next_action_date", sa.Date(), nullable=True),
        sa.Column("notes", sa.String(), nullable=True),
        sa.Column("resolved_at", sa.DateTime(), nullable=True),
        sa.Column("resolved_reason", sa.String(), nullable=True),
        sa.Column("alerted_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["printer_id"], ["printer.id"]),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.CheckConstraint(
            "supply_level IN ('ok', 'low', 'critical_running', 'empty')",
            name="ck_printer_visit_supply_level",
        ),
        sa.CheckConstraint(
            "planned_action IN ('none', 'recheck', 'refill', 'maintenance')",
            name="ck_printer_visit_planned_action",
        ),
        sa.CheckConstraint(
            "(planned_action = 'none' AND next_action_date IS NULL) "
            "OR (planned_action <> 'none' AND next_action_date IS NOT NULL)",
            name="ck_printer_visit_planned_action_date",
        ),
        sa.CheckConstraint(
            "resolved_reason IS NULL OR resolved_reason IN ('manual', 'new_visit', 'refill', 'maintenance')",
            name="ck_printer_visit_resolved_reason",
        ),
    )
    op.create_index(
        "ix_printer_visit_printer_date_id",
        "printer_visit",
        ["printer_id", "visit_date", "id"],
        unique=False,
    )
    op.create_index(
        "ix_printer_visit_open_action_date",
        "printer_visit",
        ["next_action_date", "printer_id"],
        unique=False,
        postgresql_where=sa.text("planned_action <> 'none' AND resolved_at IS NULL"),
    )
    op.create_index(
        "uq_printer_visit_one_open_per_printer",
        "printer_visit",
        ["printer_id"],
        unique=True,
        postgresql_where=sa.text("planned_action <> 'none' AND resolved_at IS NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_printer_visit_one_open_per_printer", table_name="printer_visit")
    op.drop_index("ix_printer_visit_open_action_date", table_name="printer_visit")
    op.drop_index("ix_printer_visit_printer_date_id", table_name="printer_visit")
    op.drop_table("printer_visit")
