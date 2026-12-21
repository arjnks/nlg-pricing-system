"""Add load_port_agent_name to freight_rate_versions"""
from alembic import op
import sqlalchemy as sa

revision = "0002_load_port_agent"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "freight_rate_versions",
        sa.Column("load_port_agent_name", sa.String(length=160), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("freight_rate_versions", "load_port_agent_name")
