"""add guest and focus sessions

Revision ID: 8d21c4f1a6b0
Revises: 55656dabb0b9
Create Date: 2026-12-08 09:12:00.000000

"""

from alembic import op
import sqlalchemy as sa
import sqlmodel.sql.sqltypes


revision = "8d21c4f1a6b0"
down_revision = "55656dabb0b9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "guestsession",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "user_id",
            sa.Uuid(),
            nullable=False,
        ),
        sa.Column(
            "token_hash",
            sqlmodel.sql.sqltypes.AutoString(length=64),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sqlmodel.sql.sqltypes.UTCDateTime(),
            nullable=False,
        ),
        sa.Column(
            "last_seen_at",
            sqlmodel.sql.sqltypes.UTCDateTime(),
            nullable=False,
        ),
        sa.Column(
            "expires_at",
            sqlmodel.sql.sqltypes.UTCDateTime(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["user.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_guestsession_user_id", "guestsession", ["user_id"], unique=False
    )
    op.create_index(
        "ix_guestsession_token_hash", "guestsession", ["token_hash"], unique=True
    )

    op.create_table(
        "focussession",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("task_id", sa.Uuid(), nullable=True),
        sa.Column("target_seconds", sa.Integer(), nullable=False),
        sa.Column("elapsed_seconds", sa.Integer(), nullable=False),
        sa.Column(
            "status",
            sqlmodel.sql.sqltypes.AutoString(length=16),
            nullable=False,
        ),
        sa.Column(
            "running_since",
            sqlmodel.sql.sqltypes.UTCDateTime(),
            nullable=True,
        ),
        sa.Column(
            "created_at",
            sqlmodel.sql.sqltypes.UTCDateTime(),
            nullable=False,
        ),
        sa.Column(
            "completed_at",
            sqlmodel.sql.sqltypes.UTCDateTime(),
            nullable=True,
        ),
        sa.ForeignKeyConstraint(["owner_id"], ["user.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["task_id"], ["task.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_focussession_owner_id", "focussession", ["owner_id"], unique=False
    )
    op.create_index(
        "ix_focussession_task_id", "focussession", ["task_id"], unique=False
    )
    op.create_index(
        "ix_focussession_status", "focussession", ["status"], unique=False
    )
    op.create_index(
        "uq_focussession_active_owner",
        "focussession",
        ["owner_id"],
        unique=True,
        postgresql_where=sa.text("status = 'active'"),
    )


def downgrade() -> None:
    op.drop_index("uq_focussession_active_owner", table_name="focussession")
    op.drop_index("ix_focussession_status", table_name="focussession")
    op.drop_index("ix_focussession_task_id", table_name="focussession")
    op.drop_index("ix_focussession_owner_id", table_name="focussession")
    op.drop_table("focussession")
    op.drop_index("ix_guestsession_token_hash", table_name="guestsession")
    op.drop_index("ix_guestsession_user_id", table_name="guestsession")
    op.drop_table("guestsession")
