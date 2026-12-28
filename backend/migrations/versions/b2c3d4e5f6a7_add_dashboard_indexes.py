"""add dashboard query indexes

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-12-27 23:55:00.000000

"""

from typing import Sequence, Union

from alembic import op

revision: str = "b2c3d4e5f6a7"
down_revision: Union[str, None] = "a1b2c3d4e5f6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_index("ix_printer_status_id", "printer", ["status_id"], unique=False)
    op.create_index("ix_refill_history_date_id", "refill_history", ["date", "id"], unique=False)
    op.create_index("ix_alert_history_date_id", "alert_history", ["date", "id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_alert_history_date_id", table_name="alert_history")
    op.drop_index("ix_refill_history_date_id", table_name="refill_history")
    op.drop_index("ix_printer_status_id", table_name="printer")
