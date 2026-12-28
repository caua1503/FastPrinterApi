"""sync models: maintenance_info_history, updated_at, department unique name, refill supply fk

Revision ID: a1b2c3d4e5f6
Revises: 2c2c2b916558
Create Date: 2026-12-27 23:30:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a1b2c3d4e5f6"
down_revision: Union[str, None] = "2c2c2b916558"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "maintenance_info_history",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("printer_id", sa.Integer(), nullable=False),
        sa.Column("refill_percentage", sa.Float(), nullable=False),
        sa.Column("cleaning_percentage", sa.Float(), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["printer_id"], ["printer.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.add_column(
        "printer_maintenance_info",
        sa.Column("updated_at", sa.DateTime(), server_default=sa.text("now()"), nullable=False),
    )
    op.create_unique_constraint("uq_departments_name", "departments", ["name"])
    op.create_unique_constraint("uq_user_api_key_api_key", "user_api_key", ["api_key"])
    op.create_foreign_key(
        "refill_history_supply_id_fkey",
        "refill_history",
        "supply",
        ["supply_id"],
        ["id"],
    )


def downgrade() -> None:
    op.drop_constraint("refill_history_supply_id_fkey", "refill_history", type_="foreignkey")
    op.drop_constraint("uq_user_api_key_api_key", "user_api_key", type_="unique")
    op.drop_constraint("uq_departments_name", "departments", type_="unique")
    op.drop_column("printer_maintenance_info", "updated_at")
    op.drop_table("maintenance_info_history")
