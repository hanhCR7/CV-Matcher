"""Initial PostgreSQL schema for CV-JD Matcher.

Revision ID: 0001_initial_pg
Revises:
Create Date: 2026-12-18 20:25:00
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op

revision: str = "0001_initial_pg"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

UPGRADE_SQL = [
    """
    CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('admin', 'recruiter', 'viewer')),
        password_hash TEXT,
        google_sub TEXT UNIQUE,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        recruiter_requested_at TIMESTAMPTZ,
        token_version INTEGER NOT NULL DEFAULT 0,
        email_verified BOOLEAN NOT NULL DEFAULT FALSE
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        raw_text TEXT NOT NULL,
        parsed_json JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        owner_id TEXT,
        embedding_weight INTEGER NOT NULL DEFAULT 40
    )
    """,
    "CREATE INDEX IF NOT EXISTS idx_jobs_created_at ON jobs(created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_jobs_owner_id ON jobs(owner_id)",
    """
    CREATE TABLE IF NOT EXISTS candidates (
        id TEXT PRIMARY KEY,
        job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        filename TEXT NOT NULL,
        parsed_json JSONB NOT NULL,
        match_json JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        owner_id TEXT,
        status TEXT NOT NULL DEFAULT 'new',
        recruiter_note TEXT NOT NULL DEFAULT '',
        interview_guide_json JSONB
    )
    """,
    "CREATE INDEX IF NOT EXISTS idx_candidates_job_id ON candidates(job_id)",
    "CREATE INDEX IF NOT EXISTS idx_candidates_job_owner ON candidates(job_id, owner_id)",
    "CREATE INDEX IF NOT EXISTS idx_candidates_job_status ON candidates(job_id, status)",
    """
    CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        actor_id TEXT,
        actor_email TEXT NOT NULL,
        action TEXT NOT NULL,
        target_id TEXT,
        target_label TEXT NOT NULL DEFAULT '',
        detail TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
    """,
    "CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created_at ON audit_logs(action, created_at DESC)",
    """
    CREATE TABLE IF NOT EXISTS email_otps (
        email TEXT PRIMARY KEY,
        code_hash TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
    """,
    "CREATE INDEX IF NOT EXISTS idx_email_otps_expires_at ON email_otps(expires_at)",
]


def upgrade() -> None:
    for stmt in UPGRADE_SQL:
        op.execute(stmt)


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS email_otps CASCADE")
    op.execute("DROP TABLE IF EXISTS audit_logs CASCADE")
    op.execute("DROP TABLE IF EXISTS candidates CASCADE")
    op.execute("DROP TABLE IF EXISTS jobs CASCADE")
    op.execute("DROP TABLE IF EXISTS users CASCADE")
