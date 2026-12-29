"""add printer qr_token

Revision ID: f6a7b8c9d0e1
Revises: e5f6a7b8c9d0
Create Date: 2026-12-29 12:20:00.000000

"""

import secrets
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "f6a7b8c9d0e1"
down_revision: Union[str, None] = "e5f6a7b8c9d0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("printer", sa.Column("qr_token", sa.String(32), nullable=True))

    connection = op.get_bind()
    rows = connection.execute(sa.text("SELECT id FROM printer WHERE qr_token IS NULL")).fetchall()
    used_tokens: set[str] = set()
    for (printer_id,) in rows:
        token = secrets.token_urlsafe(9)
        while token in used_tokens:
            token = secrets.token_urlsafe(9)
        used_tokens.add(token)
        connection.execute(
            sa.text("UPDATE printer SET qr_token = :token WHERE id = :id"),
            {"token": token, "id": printer_id},
        )

    op.alter_column("printer", "qr_token", existing_type=sa.String(32), nullable=False)
    op.create_index("uq_printer_qr_token", "printer", ["qr_token"], unique=True)


def downgrade() -> None:
    op.drop_index("uq_printer_qr_token", table_name="printer")
    op.drop_column("printer", "qr_token")
