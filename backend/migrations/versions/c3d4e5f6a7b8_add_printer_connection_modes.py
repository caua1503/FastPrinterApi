"""add printer connection modes

Revision ID: c3d4e5f6a7b8
Revises: b2c3d4e5f6a7
Create Date: 2026-12-28 13:20:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "c3d4e5f6a7b8"
down_revision: Union[str, None] = "b2c3d4e5f6a7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("printer", sa.Column("connection_type", sa.String(), nullable=False, server_default="network"))
    op.add_column("printer", sa.Column("host_name", sa.String(), nullable=True))
    op.alter_column("printer", "ip", existing_type=sa.String(), nullable=True)
    op.drop_constraint("printer_ip_key", "printer", type_="unique")
    op.create_check_constraint(
        "ck_printer_connection_type",
        "printer",
        "connection_type IN ('network', 'shared', 'local')",
    )
    op.create_index(
        "uq_printer_network_ip",
        "printer",
        ["ip"],
        unique=True,
        postgresql_where=sa.text("connection_type = 'network' AND ip IS NOT NULL"),
    )


def downgrade() -> None:
    # Fails if rows contain NULL ip or duplicate ip values from shared printers.
    op.drop_index("uq_printer_network_ip", table_name="printer")
    op.drop_constraint("ck_printer_connection_type", "printer", type_="check")
    op.create_unique_constraint("printer_ip_key", "printer", ["ip"])
    op.alter_column("printer", "ip", existing_type=sa.String(), nullable=False)
    op.drop_column("printer", "host_name")
    op.drop_column("printer", "connection_type")
