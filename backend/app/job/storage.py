"""PostgreSQL persistence for jobs, matched candidates, users, audit logs, and OTPs.

Uses psycopg v3 with a thread-safe ConnectionPool, native JSONB / TIMESTAMPTZ types,
row-level locking (`FOR UPDATE`), and batch SQL updates to eliminate N+1 queries.
"""
from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Any, Mapping, TypeVar

from psycopg.types.json import Jsonb
from pydantic import BaseModel

from ..core import db, mailer
from ..core.models import CandidateOut, InterviewGuide, JobOut, MatchResult, ParsedCV, ParsedJob

# Re-export `get_conn` so sibling modules (`user_store`, `otp_store`, `audit`) keep a single entry point.
get_conn = db.get_conn

TModel = TypeVar("TModel", bound=BaseModel)

SCHEMA_STATEMENTS: tuple[str, ...] = (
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
        interview_guide_json JSONB,
        last_notified_status TEXT,
        last_notified_at TIMESTAMPTZ,
        storage_key TEXT,
        consent_at TIMESTAMPTZ,
        embedding_json JSONB
    )
    """,
    "CREATE INDEX IF NOT EXISTS idx_candidates_job_id ON candidates(job_id)",
    "CREATE INDEX IF NOT EXISTS idx_candidates_job_owner ON candidates(job_id, owner_id)",
    "CREATE INDEX IF NOT EXISTS idx_candidates_job_status ON candidates(job_id, status)",
    "ALTER TABLE candidates ADD COLUMN IF NOT EXISTS last_notified_status TEXT",
    "ALTER TABLE candidates ADD COLUMN IF NOT EXISTS last_notified_at TIMESTAMPTZ",
    "ALTER TABLE candidates ADD COLUMN IF NOT EXISTS storage_key TEXT",
    "ALTER TABLE candidates ADD COLUMN IF NOT EXISTS consent_at TIMESTAMPTZ",
    "ALTER TABLE candidates ADD COLUMN IF NOT EXISTS embedding_json JSONB",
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
)


def init_db() -> None:
    """Đảm bảo các bảng và chỉ mục PostgreSQL đã tồn tại (đồng bộ với Alembic migration 0001)."""
    with get_conn() as conn:
        for stmt in SCHEMA_STATEMENTS:
            conn.execute(stmt)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _as_datetime(value: datetime | str) -> datetime:
    if isinstance(value, datetime):
        return value
    return datetime.fromisoformat(value)


def _parse_model(model_cls: type[TModel], raw: Any) -> TModel:
    if isinstance(raw, (str, bytes, bytearray)):
        return model_cls.model_validate(json.loads(raw))
    return model_cls.model_validate(raw)


def create_job(title: str, raw_text: str, parsed: ParsedJob, owner_id: str | None = None) -> JobOut:
    job_id = str(uuid.uuid4())
    created_at = _now()
    with get_conn() as conn:
        row = conn.execute(
            """INSERT INTO jobs (id, title, raw_text, parsed_json, created_at, owner_id)
               VALUES (%s, %s, %s, %s, %s, %s)
               RETURNING *, 0 AS candidate_count""",
            (job_id, title, raw_text, Jsonb(parsed.model_dump(mode="json")), created_at, owner_id),
        ).fetchone()
    assert row is not None
    return _row_to_job(row)


def list_jobs() -> list[JobOut]:
    """Lấy danh sách vị trí kèm số lượng CV bằng 1 lần LEFT JOIN gom nhóm (không bị N+1 query)."""
    with get_conn() as conn:
        rows = conn.execute(
            """SELECT j.*, COALESCE(c.cnt, 0) AS candidate_count
               FROM jobs j
               LEFT JOIN (
                   SELECT job_id, COUNT(*)::int AS cnt
                   FROM candidates
                   GROUP BY job_id
               ) c ON c.job_id = j.id
               ORDER BY j.created_at DESC"""
        ).fetchall()
    return [_row_to_job(r) for r in rows]


def get_job(job_id: str) -> JobOut | None:
    with get_conn() as conn:
        row = conn.execute(
            """SELECT j.*, (SELECT COUNT(*)::int FROM candidates c WHERE c.job_id = j.id) AS candidate_count
               FROM jobs j WHERE j.id = %s""",
            (job_id,),
        ).fetchone()
    return _row_to_job(row) if row else None


def delete_job(job_id: str) -> None:
    with get_conn() as conn:
        # Khóa ngoại `ON DELETE CASCADE` trên `candidates.job_id` tự động xóa toàn bộ CV thuộc vị trí này.
        conn.execute("DELETE FROM jobs WHERE id = %s", (job_id,))


def update_job_weights(job_id: str, embedding_weight: int) -> tuple[JobOut, list[CandidateOut]] | None:
    """Cập nhật tỷ lệ chấm điểm của vị trí và tính lại `final_score` bằng 1 câu Batch UPDATE duy nhất."""
    from ..matching import matcher

    safe_weight = max(0, min(100, int(embedding_weight)))
    with get_conn() as conn:
        job_row = conn.execute(
            """UPDATE jobs
               SET embedding_weight = %s
               WHERE id = %s
               RETURNING *, (SELECT COUNT(*)::int FROM candidates c WHERE c.job_id = jobs.id) AS candidate_count""",
            (safe_weight, job_id),
        ).fetchone()
        if job_row is None:
            return None

        cand_rows = conn.execute(
            """SELECT c.*, (SELECT u.email FROM users u WHERE u.id = c.owner_id) AS owner_email
               FROM candidates c
               WHERE c.job_id = %s
               FOR UPDATE OF c""",
            (job_id,),
        ).fetchall()

        if cand_rows:
            ids: list[str] = []
            match_payloads: list[str] = []
            recomputed_by_id: dict[str, MatchResult] = {}
            for r in cand_rows:
                match = _parse_model(MatchResult, r["match_json"])
                recomputed = matcher.recompute_match_score(match, safe_weight)
                ids.append(r["id"])
                match_payloads.append(recomputed.model_dump_json())
                recomputed_by_id[r["id"]] = recomputed

            conn.execute(
                """UPDATE candidates AS c
                   SET match_json = v.match_json::jsonb
                   FROM UNNEST(%s::text[], %s::text[]) AS v(id, match_json)
                   WHERE c.id = v.id AND c.job_id = %s""",
                (ids, match_payloads, job_id),
            )
            candidates = [
                _row_to_candidate(r, match_override=recomputed_by_id[r["id"]])
                for r in cand_rows
            ]
        else:
            candidates = []

    candidates.sort(key=lambda c: c.match.final_score, reverse=True)
    return _row_to_job(job_row), candidates


def add_candidate(
    job_id: str,
    filename: str,
    parsed: ParsedCV,
    match: MatchResult,
    owner_id: str | None = None,
    *,
    storage_key: str | None = None,
    consent_at: datetime | None = None,
    embedding: list[float] | None = None,
) -> CandidateOut:
    cand_id = str(uuid.uuid4())
    created_at = _now()
    with get_conn() as conn:
        row = conn.execute(
            """INSERT INTO candidates (
                   id, job_id, filename, parsed_json, match_json, created_at, owner_id,
                   storage_key, consent_at, embedding_json
               )
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
               RETURNING *, (SELECT u.email FROM users u WHERE u.id = candidates.owner_id) AS owner_email""",
            (
                cand_id,
                job_id,
                filename,
                Jsonb(parsed.model_dump(mode="json")),
                Jsonb(match.model_dump(mode="json")),
                created_at,
                owner_id,
                storage_key,
                consent_at,
                Jsonb(embedding) if embedding is not None else None,
            ),
        ).fetchone()
    assert row is not None
    return _row_to_candidate(row)


def set_candidate_storage_key(candidate_id: str, storage_key: str) -> None:
    with get_conn() as conn:
        conn.execute(
            "UPDATE candidates SET storage_key = %s WHERE id = %s",
            (storage_key, candidate_id),
        )


def list_candidate_embeddings(*, owner_id: str | None = None) -> dict[str, list[float]]:
    """Đọc vector embedding đã lưu sẵn của các ứng viên thuộc phạm vi quản lý."""
    with get_conn() as conn:
        if owner_id is None:
            rows = conn.execute(
                "SELECT id, embedding_json FROM candidates WHERE embedding_json IS NOT NULL"
            ).fetchall()
        else:
            rows = conn.execute(
                """SELECT c.id, c.embedding_json
                   FROM candidates c
                   JOIN jobs j ON j.id = c.job_id
                   WHERE j.owner_id = %s AND c.embedding_json IS NOT NULL""",
                (owner_id,),
            ).fetchall()
    out: dict[str, list[float]] = {}
    for r in rows:
        raw = r["embedding_json"]
        if isinstance(raw, list):
            out[r["id"]] = raw
    return out


def list_candidates(job_id: str, owner_id: str | None = None) -> list[CandidateOut]:
    with get_conn() as conn:
        if owner_id is None:
            rows = conn.execute(
                """SELECT c.*, u.email AS owner_email
                   FROM candidates c
                   LEFT JOIN users u ON u.id = c.owner_id
                   WHERE c.job_id = %s
                   ORDER BY (c.match_json->>'final_score')::double precision DESC, c.created_at DESC""",
                (job_id,),
            ).fetchall()
        else:
            rows = conn.execute(
                """SELECT c.*, u.email AS owner_email
                   FROM candidates c
                   LEFT JOIN users u ON u.id = c.owner_id
                   WHERE c.job_id = %s AND c.owner_id = %s
                   ORDER BY (c.match_json->>'final_score')::double precision DESC, c.created_at DESC""",
                (job_id, owner_id),
            ).fetchall()
    return [_row_to_candidate(r) for r in rows]


def list_candidates_by_managed_jobs(*, owner_id: str | None = None) -> dict[str, list[CandidateOut]]:
    """Lấy toàn bộ ứng viên gom theo `job_id` bằng 1 truy vấn SQL duy nhất (khử N+1 trên Dashboard `/jobs`).

    - `owner_id=None` (admin): trả ứng viên của mọi vị trí.
    - `owner_id=<user_id>` (recruiter): chỉ trả ứng viên thuộc các vị trí do chính user đó tạo.
    """
    with get_conn() as conn:
        if owner_id is None:
            rows = conn.execute(
                """SELECT c.*, u.email AS owner_email
                   FROM candidates c
                   LEFT JOIN users u ON u.id = c.owner_id
                   ORDER BY c.job_id, (c.match_json->>'final_score')::double precision DESC, c.created_at DESC"""
            ).fetchall()
        else:
            rows = conn.execute(
                """SELECT c.*, u.email AS owner_email
                   FROM candidates c
                   JOIN jobs j ON j.id = c.job_id
                   LEFT JOIN users u ON u.id = c.owner_id
                   WHERE j.owner_id = %s
                   ORDER BY c.job_id, (c.match_json->>'final_score')::double precision DESC, c.created_at DESC""",
                (owner_id,),
            ).fetchall()

    grouped: dict[str, list[CandidateOut]] = {}
    for r in rows:
        cand = _row_to_candidate(r)
        grouped.setdefault(cand.job_id, []).append(cand)
    return grouped


def get_candidate(candidate_id: str) -> CandidateOut | None:
    with get_conn() as conn:
        row = conn.execute(
            """SELECT c.*, u.email AS owner_email
               FROM candidates c
               LEFT JOIN users u ON u.id = c.owner_id
               WHERE c.id = %s""",
            (candidate_id,),
        ).fetchone()
    return _row_to_candidate(row) if row else None


def delete_candidate(candidate_id: str) -> bool:
    """Delete a candidate. Returns False if no such candidate existed."""
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM candidates WHERE id = %s", (candidate_id,))
        return cur.rowcount > 0


def update_candidate(
    candidate_id: str,
    *,
    status: str | None = None,
    recruiter_note: str | None = None,
) -> CandidateOut | None:
    with get_conn() as conn:
        updated = conn.execute(
            """UPDATE candidates
               SET status = COALESCE(%s, status, 'new'),
                   recruiter_note = COALESCE(%s, recruiter_note, '')
               WHERE id = %s
               RETURNING *, (SELECT u.email FROM users u WHERE u.id = candidates.owner_id) AS owner_email""",
            (status, recruiter_note, candidate_id),
        ).fetchone()
    return _row_to_candidate(updated) if updated else None


def save_candidate_interview_guide(candidate_id: str, guide: InterviewGuide) -> CandidateOut | None:
    with get_conn() as conn:
        updated = conn.execute(
            """UPDATE candidates
               SET interview_guide_json = %s
               WHERE id = %s
               RETURNING *, (SELECT u.email FROM users u WHERE u.id = candidates.owner_id) AS owner_email""",
            (Jsonb(guide.model_dump(mode="json")), candidate_id),
        ).fetchone()
    return _row_to_candidate(updated) if updated else None


def mark_candidates_notified(job_id: str, items: list[tuple[str, str]]) -> datetime:
    """Ghi nhận trạng thái & thời điểm gửi email thông báo cho nhiều hồ sơ bằng 1 câu Batch UPDATE."""
    notified_at = _now()
    if not items:
        return notified_at
    ids = [cid for cid, _ in items]
    statuses = [st for _, st in items]
    with get_conn() as conn:
        conn.execute(
            """UPDATE candidates AS c
               SET last_notified_status = v.status,
                   last_notified_at = %s
               FROM UNNEST(%s::text[], %s::text[]) AS v(id, status)
               WHERE c.id = v.id AND c.job_id = %s""",
            (notified_at, ids, statuses, job_id),
        )
    return notified_at


def auto_triage_candidates(
    job_id: str,
    *,
    shortlist_from: float | None = 75.0,
    reject_below: float | None = 50.0,
) -> tuple[set[str], set[str], list[CandidateOut]]:
    """Phân loại hàng loạt hồ sơ `new` trực tiếp trên cột JSONB bằng 1 câu UPDATE duy nhất (không N+1)."""
    with get_conn() as conn:
        conn.execute("SELECT id FROM jobs WHERE id = %s FOR UPDATE", (job_id,))

        if shortlist_from is not None or reject_below is not None:
            changed_rows = conn.execute(
                """UPDATE candidates
                   SET status = CASE
                       WHEN %s::double precision IS NOT NULL
                            AND (match_json->>'final_score')::double precision >= %s::double precision
                       THEN 'shortlisted'
                       WHEN %s::double precision IS NOT NULL
                            AND (match_json->>'final_score')::double precision < %s::double precision
                       THEN 'rejected'
                       ELSE status
                   END
                   WHERE job_id = %s
                     AND (status IS NULL OR status = 'new')
                     AND (
                         (%s::double precision IS NOT NULL
                          AND (match_json->>'final_score')::double precision >= %s::double precision)
                         OR
                         (%s::double precision IS NOT NULL
                          AND (match_json->>'final_score')::double precision < %s::double precision)
                     )
                   RETURNING id, status""",
                (
                    shortlist_from,
                    shortlist_from,
                    reject_below,
                    reject_below,
                    job_id,
                    shortlist_from,
                    shortlist_from,
                    reject_below,
                    reject_below,
                ),
            ).fetchall()
        else:
            changed_rows = []

        all_rows = conn.execute(
            """SELECT c.*, u.email AS owner_email
               FROM candidates c
               LEFT JOIN users u ON u.id = c.owner_id
               WHERE c.job_id = %s
               ORDER BY (c.match_json->>'final_score')::double precision DESC, c.created_at DESC""",
            (job_id,),
        ).fetchall()

    shortlisted_ids = {r["id"] for r in changed_rows if r["status"] == "shortlisted"}
    rejected_ids = {r["id"] for r in changed_rows if r["status"] == "rejected"}
    return shortlisted_ids, rejected_ids, [_row_to_candidate(r) for r in all_rows]


def _row_to_job(row: Mapping[str, Any]) -> JobOut:
    raw_weight = row.get("embedding_weight")
    emb_weight = int(raw_weight) if raw_weight is not None else 40
    return JobOut(
        id=row["id"],
        title=row["title"],
        raw_text=row["raw_text"],
        parsed=_parse_model(ParsedJob, row["parsed_json"]),
        created_at=_as_datetime(row["created_at"]),
        candidate_count=int(row.get("candidate_count") or 0),
        owner_id=row.get("owner_id"),
        embedding_weight=emb_weight,
    )


def _row_to_candidate(
    row: Mapping[str, Any],
    *,
    match_override: MatchResult | None = None,
) -> CandidateOut:
    raw_guide = row.get("interview_guide_json")
    guide = _parse_model(InterviewGuide, raw_guide) if raw_guide else None
    parsed = _parse_model(ParsedCV, row["parsed_json"])
    match = match_override if match_override is not None else _parse_model(MatchResult, row["match_json"])
    contact_email = mailer.normalize_recipient_email(parsed.email, row.get("owner_email"))
    last_notified_status = row.get("last_notified_status") or None
    raw_notified_at = row.get("last_notified_at")
    last_notified_at = _as_datetime(raw_notified_at) if raw_notified_at else None
    raw_consent_at = row.get("consent_at")
    consent_at = _as_datetime(raw_consent_at) if raw_consent_at else None
    return CandidateOut(
        id=row["id"],
        job_id=row["job_id"],
        filename=row["filename"],
        parsed=parsed,
        match=match,
        created_at=_as_datetime(row["created_at"]),
        owner_id=row.get("owner_id"),
        status=row.get("status") or "new",
        recruiter_note=row.get("recruiter_note") or "",
        interview_guide=guide,
        contact_email=contact_email,
        last_notified_status=last_notified_status,
        last_notified_at=last_notified_at,
        storage_key=row.get("storage_key") or None,
        consent_at=consent_at,
    )
