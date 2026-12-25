"""Thêm lưu trữ khóa S3/MinIO (`storage_key`), dấu đồng ý (`consent_at`) và vector embedding (`embedding_json`).

Revision ID: 0004_storage_consent_embedding
Revises: 0003_candidate_email_tracking
Create Date: 2026-12-24
"""
from __future__ import annotations

from alembic import op

revision = "0004_storage_consent_embedding"
down_revision = "0003_candidate_email_tracking"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE candidates ADD COLUMN IF NOT EXISTS storage_key TEXT")
    op.execute("ALTER TABLE candidates ADD COLUMN IF NOT EXISTS consent_at TIMESTAMPTZ")
    op.execute("ALTER TABLE candidates ADD COLUMN IF NOT EXISTS embedding_json JSONB")


def downgrade() -> None:
    op.execute("ALTER TABLE candidates DROP COLUMN IF EXISTS embedding_json")
    op.execute("ALTER TABLE candidates DROP COLUMN IF EXISTS consent_at")
    op.execute("ALTER TABLE candidates DROP COLUMN IF EXISTS storage_key")
