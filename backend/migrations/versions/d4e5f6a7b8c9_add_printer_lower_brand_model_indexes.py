"""add printer lower brand and model indexes

Revision ID: d4e5f6a7b8c9
Revises: c3d4e5f6a7b8
Create Date: 2026-12-28 20:00:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "d4e5f6a7b8c9"
down_revision: Union[str, None] = "c3d4e5f6a7b8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_index("ix_printer_lower_brand", "printer", [sa.text("lower(brand)")], unique=False)
    op.create_index("ix_printer_lower_model", "printer", [sa.text("lower(model)")], unique=False)


def downgrade() -> None:
    op.drop_index("ix_printer_lower_model", table_name="printer")
    op.drop_index("ix_printer_lower_brand", table_name="printer")
