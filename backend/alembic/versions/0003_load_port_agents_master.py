"""Add load_port_agents master table and load_port_agent_id FK on freight_rate_versions"""
import re
import uuid
from datetime import datetime, timezone

from alembic import op
import sqlalchemy as sa

revision = "0003_load_port_agents_master"
down_revision = "0002_load_port_agent"
branch_labels = None
depends_on = None


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s]", " ", text.lower())).strip()


def upgrade() -> None:
    op.create_table(
        "load_port_agents",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("normalized_name", sa.String(length=160), nullable=False, unique=True),
        sa.Column("country", sa.String(length=120), nullable=True),
        sa.Column("contact_info", sa.String(length=255), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_by", sa.String(length=36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("updated_by", sa.String(length=36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    with op.batch_alter_table("freight_rate_versions") as batch_op:
        batch_op.add_column(sa.Column("load_port_agent_id", sa.String(length=36), nullable=True))
        batch_op.create_foreign_key(
            "fk_rate_versions_load_port_agent",
            "load_port_agents",
            ["load_port_agent_id"],
            ["id"],
            ondelete="RESTRICT",
        )

    # Backfill existing non-null free-text load_port_agent_name values into master (draft rows linked; published rows stay untouched for trigger safety)
    conn = op.get_bind()
    rows = conn.execute(
        sa.text("SELECT DISTINCT load_port_agent_name FROM freight_rate_versions WHERE load_port_agent_name IS NOT NULL AND trim(load_port_agent_name) <> ''")
    ).fetchall()
    now = datetime.now(timezone.utc)
    seen = {}
    for (raw_name,) in rows:
        name = raw_name.strip()
        nk = _norm(name)
        if not nk or nk in seen:
            continue
        aid = str(uuid.uuid4())
        conn.execute(
            sa.text(
                "INSERT INTO load_port_agents (id, name, normalized_name, is_active, created_at, updated_at) "
                "VALUES (:id, :name, :nk, :active, :now, :now)"
            ),
            {"id": aid, "name": name, "nk": nk, "active": True, "now": now},
        )
        seen[nk] = aid


def downgrade() -> None:
    with op.batch_alter_table("freight_rate_versions") as batch_op:
        batch_op.drop_constraint("fk_rate_versions_load_port_agent", type_="foreignkey")
        batch_op.drop_column("load_port_agent_id")
    op.drop_table("load_port_agents")
