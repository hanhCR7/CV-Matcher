"""Thêm cột theo dõi email thông báo ứng viên (`last_notified_status`, `last_notified_at`).

Revision ID: 0003_candidate_email_tracking
Revises: 0002_upload_jobs
Create Date: 2026-12-22 22:05:00
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op

revision: str = "0003_candidate_email_tracking"
down_revision: Union[str, None] = "0002_upload_jobs"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE candidates ADD COLUMN IF NOT EXISTS last_notified_status TEXT")
    op.execute("ALTER TABLE candidates ADD COLUMN IF NOT EXISTS last_notified_at TIMESTAMPTZ")


def downgrade() -> None:
    op.execute("ALTER TABLE candidates DROP COLUMN IF EXISTS last_notified_at")
    op.execute("ALTER TABLE candidates DROP COLUMN IF EXISTS last_notified_status")
