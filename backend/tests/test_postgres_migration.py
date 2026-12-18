"""Kiểm thử chuyên biệt cho PostgreSQL: di chuyển dữ liệu idempotent và khóa đồng thời FOR UPDATE."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import sqlite3

from app.auth import otp_store, user_store
from app.job import storage
from scripts.migrate_sqlite_to_postgres import migrate_sqlite_to_postgres


def test_sqlite_to_postgres_migration_is_idempotent(tmp_path, tmp_db):
    src_db = tmp_path / "source.db"
    conn = sqlite3.connect(str(src_db))
    conn.executescript(
        """
        CREATE TABLE users (
            id TEXT PRIMARY KEY,
            email TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            role TEXT NOT NULL,
            password_hash TEXT,
            google_sub TEXT UNIQUE,
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL,
            recruiter_requested_at TEXT,
            token_version INTEGER NOT NULL DEFAULT 0,
            email_verified INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE jobs (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            raw_text TEXT NOT NULL,
            parsed_json TEXT NOT NULL,
            created_at TEXT NOT NULL,
            owner_id TEXT,
            embedding_weight INTEGER NOT NULL DEFAULT 40
        );
        CREATE TABLE candidates (
            id TEXT PRIMARY KEY,
            job_id TEXT NOT NULL,
            filename TEXT NOT NULL,
            parsed_json TEXT NOT NULL,
            match_json TEXT NOT NULL,
            created_at TEXT NOT NULL,
            owner_id TEXT,
            status TEXT NOT NULL DEFAULT 'new',
            recruiter_note TEXT NOT NULL DEFAULT '',
            interview_guide_json TEXT
        );
        """
    )
    conn.execute(
        "INSERT INTO users (id, email, name, role, is_active, created_at, email_verified) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ("u-1", "hr@example.com", "HR", "recruiter", 1, "2026-10-01T10:00:00+00:00", 1),
    )
    conn.execute(
        "INSERT INTO jobs (id, title, raw_text, parsed_json, created_at, owner_id, embedding_weight) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ("j-1", "AI Engineer", "JD text", '{"title":"AI Engineer"}', "2026-10-02T10:00:00+00:00", "u-1", 65),
    )
    conn.execute(
        "INSERT INTO candidates (id, job_id, filename, parsed_json, match_json, created_at, owner_id, status, recruiter_note) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (
            "c-1",
            "j-1",
            "cv.pdf",
            '{"full_name":"Tran B"}',
            '{"embedding_score":80,"llm_score":90,"final_score":83.5}',
            "2026-10-03T10:00:00+00:00",
            "u-1",
            "shortlisted",
            "Ứng viên sáng giá",
        ),
    )
    conn.commit()
    conn.close()

    first = migrate_sqlite_to_postgres(src_db, tmp_db)
    second = migrate_sqlite_to_postgres(src_db, tmp_db)

    assert first["users"]["postgres"] == 1
    assert second["users"]["postgres"] == 1
    assert second["jobs"]["postgres"] == 1
    assert second["candidates"]["postgres"] == 1

    user = user_store.get_by_id("u-1")
    assert user is not None and user.email_verified is True and user.is_active is True

    job = storage.get_job("j-1")
    assert job is not None and job.embedding_weight == 65 and job.candidate_count == 1

    cand = storage.get_candidate("c-1")
    assert cand is not None and cand.status == "shortlisted" and cand.match.final_score == 83.5


def test_concurrent_otp_verification_allows_only_one_consumer(tmp_db):
    code = otp_store.issue_otp("race@example.com")

    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(lambda _: otp_store.verify_and_consume_otp("race@example.com", code), range(6)))

    assert results.count(True) == 1
    assert results.count(False) == 5


def test_concurrent_mutual_admin_demotion_preserves_at_least_one_admin(tmp_db):
    admin_a = user_store.create_user("a@example.com", "Admin A", "admin", "hash", email_verified=True)
    admin_b = user_store.create_user("b@example.com", "Admin B", "admin", "hash", email_verified=True)

    def _demote(uid: str) -> str:
        try:
            user_store.update_user(uid, role="viewer")
            return "demoted"
        except user_store.LastAdmin:
            return "blocked_last_admin"

    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes = list(pool.map(_demote, [admin_a.id, admin_b.id]))

    assert sorted(outcomes) == ["blocked_last_admin", "demoted"]
    remaining_admins = [u for u in user_store.list_users() if u.role == "admin" and u.is_active]
    assert len(remaining_admins) == 1
