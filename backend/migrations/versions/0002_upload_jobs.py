"""Thêm bảng hàng đợi upload CV bất đồng bộ `upload_jobs`.

Revision ID: 0002_upload_jobs
Revises: 0001_initial_pg
Create Date: 2026-12-20 20:40:00
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op

revision: str = "0002_upload_jobs"
down_revision: Union[str, None] = "0001_initial_pg"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

UPGRADE_SQL = [
    """
    CREATE TABLE IF NOT EXISTS upload_jobs (
        id TEXT PRIMARY KEY,
        job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        owner_id TEXT,
        filename TEXT NOT NULL,
        content BYTEA,
        status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'done', 'failed')),
        attempts INTEGER NOT NULL DEFAULT 0,
        error TEXT NOT NULL DEFAULT '',
        candidate_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
    """,
    "CREATE INDEX IF NOT EXISTS idx_upload_jobs_job_id ON upload_jobs(job_id, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_upload_jobs_status ON upload_jobs(status, created_at)",
]


def upgrade() -> None:
    for stmt in UPGRADE_SQL:
        op.execute(stmt)


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS upload_jobs CASCADE")
