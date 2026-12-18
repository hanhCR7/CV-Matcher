"""Di chuyển toàn bộ dữ liệu từ file SQLite (`cv_matcher.db`) sang PostgreSQL.

Cách chạy:
    cd backend
    ./venv/bin/python scripts/migrate_sqlite_to_postgres.py --sqlite cv_matcher.db

Đặc điểm:
- Toàn bộ quá trình chạy trong 1 giao dịch nguyên tử (lỗi giữa chừng tự động rollback).
- Hỗ trợ cả schema SQLite đời cũ (thiếu cột `embedding_weight`, `interview_guide_json`, `email_verified`...).
- Có tính chất idempotent (`ON CONFLICT DO UPDATE`): chạy lại nhiều lần không bị trùng lặp bản ghi.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sqlite3
import sys
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from dotenv import load_dotenv
import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

load_dotenv(BACKEND_DIR / ".env")

from app.core import db
from app.job import storage


def _parse_ts(raw: str | None, *, allow_none: bool = False) -> datetime | None:
    if raw is None or str(raw).strip() == "":
        return None if allow_none else datetime.now(timezone.utc)
    dt = datetime.fromisoformat(str(raw).strip())
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def _parse_jsonb(raw: str | None, *, allow_none: bool = False) -> Jsonb | None:
    if raw is None or str(raw).strip() == "":
        return None if allow_none else Jsonb({})
    return Jsonb(json.loads(raw))


def _sqlite_tables(sconn: sqlite3.Connection) -> set[str]:
    rows = sconn.execute("SELECT name FROM sqlite_master WHERE type = 'table'").fetchall()
    return {r[0] for r in rows}


def _col(row: sqlite3.Row, key: str, default: Any = None) -> Any:
    return row[key] if key in row.keys() and row[key] is not None else default


def migrate_sqlite_to_postgres(
    sqlite_path: str | Path,
    pg_dsn: str | None = None,
) -> dict[str, dict[str, int]]:
    """Chuyển dữ liệu 5 bảng từ `sqlite_path` sang PostgreSQL `pg_dsn`.
    Trả về thống kê `{table: {"sqlite": n_src, "migrated": n_upserted, "postgres": n_total}}`.
    """
    src = Path(sqlite_path)
    if not src.exists():
        raise FileNotFoundError(f"Không tìm thấy file SQLite: {src}")

    target_dsn = db.normalize_dsn(pg_dsn or db.get_database_url())

    sconn = sqlite3.connect(str(src))
    sconn.row_factory = sqlite3.Row
    tables = _sqlite_tables(sconn)

    stats: dict[str, dict[str, int]] = {}

    try:
        with psycopg.connect(target_dsn, row_factory=dict_row) as pconn:
            with pconn.transaction():
                for stmt in storage.SCHEMA_STATEMENTS:
                    pconn.execute(stmt)

                # 1. users
                u_rows = sconn.execute("SELECT * FROM users").fetchall() if "users" in tables else []
                for r in u_rows:
                    role = _col(r, "role", "viewer")
                    google_sub = _col(r, "google_sub", None)
                    default_verified = 1 if (role == "admin" or google_sub is not None) else 0
                    pconn.execute(
                        """INSERT INTO users (
                               id, email, name, role, password_hash, google_sub,
                               is_active, created_at, recruiter_requested_at, token_version, email_verified
                           )
                           VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                           ON CONFLICT (id) DO UPDATE SET
                               email = EXCLUDED.email,
                               name = EXCLUDED.name,
                               role = EXCLUDED.role,
                               password_hash = EXCLUDED.password_hash,
                               google_sub = EXCLUDED.google_sub,
                               is_active = EXCLUDED.is_active,
                               created_at = EXCLUDED.created_at,
                               recruiter_requested_at = EXCLUDED.recruiter_requested_at,
                               token_version = EXCLUDED.token_version,
                               email_verified = EXCLUDED.email_verified""",
                        (
                            r["id"],
                            r["email"],
                            r["name"],
                            role,
                            _col(r, "password_hash", None),
                            google_sub,
                            bool(_col(r, "is_active", 1)),
                            _parse_ts(_col(r, "created_at")),
                            _parse_ts(_col(r, "recruiter_requested_at"), allow_none=True),
                            int(_col(r, "token_version", 0)),
                            bool(_col(r, "email_verified", default_verified)),
                        ),
                    )

                # 2. jobs
                j_rows = sconn.execute("SELECT * FROM jobs").fetchall() if "jobs" in tables else []
                valid_job_ids: set[str] = set()
                for r in j_rows:
                    valid_job_ids.add(r["id"])
                    pconn.execute(
                        """INSERT INTO jobs (
                               id, title, raw_text, parsed_json, created_at, owner_id, embedding_weight
                           )
                           VALUES (%s, %s, %s, %s, %s, %s, %s)
                           ON CONFLICT (id) DO UPDATE SET
                               title = EXCLUDED.title,
                               raw_text = EXCLUDED.raw_text,
                               parsed_json = EXCLUDED.parsed_json,
                               created_at = EXCLUDED.created_at,
                               owner_id = EXCLUDED.owner_id,
                               embedding_weight = EXCLUDED.embedding_weight""",
                        (
                            r["id"],
                            r["title"],
                            r["raw_text"],
                            _parse_jsonb(_col(r, "parsed_json", "{}")),
                            _parse_ts(_col(r, "created_at")),
                            _col(r, "owner_id", None),
                            int(_col(r, "embedding_weight", 40)),
                        ),
                    )
                existing_jobs = pconn.execute("SELECT id FROM jobs").fetchall()
                valid_job_ids.update(row["id"] for row in existing_jobs)

                # 3. candidates
                c_rows = sconn.execute("SELECT * FROM candidates").fetchall() if "candidates" in tables else []
                migrated_candidates = 0
                for r in c_rows:
                    if r["job_id"] not in valid_job_ids:
                        continue
                    migrated_candidates += 1
                    pconn.execute(
                        """INSERT INTO candidates (
                               id, job_id, filename, parsed_json, match_json, created_at,
                               owner_id, status, recruiter_note, interview_guide_json
                           )
                           VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                           ON CONFLICT (id) DO UPDATE SET
                               job_id = EXCLUDED.job_id,
                               filename = EXCLUDED.filename,
                               parsed_json = EXCLUDED.parsed_json,
                               match_json = EXCLUDED.match_json,
                               created_at = EXCLUDED.created_at,
                               owner_id = EXCLUDED.owner_id,
                               status = EXCLUDED.status,
                               recruiter_note = EXCLUDED.recruiter_note,
                               interview_guide_json = EXCLUDED.interview_guide_json""",
                        (
                            r["id"],
                            r["job_id"],
                            r["filename"],
                            _parse_jsonb(_col(r, "parsed_json", "{}")),
                            _parse_jsonb(_col(r, "match_json", "{}")),
                            _parse_ts(_col(r, "created_at")),
                            _col(r, "owner_id", None),
                            _col(r, "status", "new") or "new",
                            _col(r, "recruiter_note", "") or "",
                            _parse_jsonb(_col(r, "interview_guide_json", None), allow_none=True),
                        ),
                    )

                # 4. audit_logs
                a_rows = sconn.execute("SELECT * FROM audit_logs").fetchall() if "audit_logs" in tables else []
                for r in a_rows:
                    pconn.execute(
                        """INSERT INTO audit_logs (
                               id, actor_id, actor_email, action, target_id, target_label, detail, created_at
                           )
                           VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                           ON CONFLICT (id) DO UPDATE SET
                               actor_id = EXCLUDED.actor_id,
                               actor_email = EXCLUDED.actor_email,
                               action = EXCLUDED.action,
                               target_id = EXCLUDED.target_id,
                               target_label = EXCLUDED.target_label,
                               detail = EXCLUDED.detail,
                               created_at = EXCLUDED.created_at""",
                        (
                            r["id"],
                            _col(r, "actor_id", None),
                            r["actor_email"],
                            r["action"],
                            _col(r, "target_id", None),
                            _col(r, "target_label", "") or "",
                            _col(r, "detail", "") or "",
                            _parse_ts(_col(r, "created_at")),
                        ),
                    )

                # 5. email_otps
                o_rows = sconn.execute("SELECT * FROM email_otps").fetchall() if "email_otps" in tables else []
                for r in o_rows:
                    pconn.execute(
                        """INSERT INTO email_otps (email, code_hash, expires_at, attempts, created_at)
                           VALUES (%s, %s, %s, %s, %s)
                           ON CONFLICT (email) DO UPDATE SET
                               code_hash = EXCLUDED.code_hash,
                               expires_at = EXCLUDED.expires_at,
                               attempts = EXCLUDED.attempts,
                               created_at = EXCLUDED.created_at""",
                        (
                            r["email"],
                            r["code_hash"],
                            _parse_ts(_col(r, "expires_at")),
                            int(_col(r, "attempts", 0)),
                            _parse_ts(_col(r, "created_at")),
                        ),
                    )

                src_counts = {
                    "users": len(u_rows),
                    "jobs": len(j_rows),
                    "candidates": len(c_rows),
                    "audit_logs": len(a_rows),
                    "email_otps": len(o_rows),
                }
                mig_counts = {
                    "users": len(u_rows),
                    "jobs": len(j_rows),
                    "candidates": migrated_candidates,
                    "audit_logs": len(a_rows),
                    "email_otps": len(o_rows),
                }
                for tbl in ("users", "jobs", "candidates", "audit_logs", "email_otps"):
                    pg_cnt = pconn.execute(f"SELECT COUNT(*)::int AS cnt FROM {tbl}").fetchone()["cnt"]
                    stats[tbl] = {
                        "sqlite": src_counts[tbl],
                        "migrated": mig_counts[tbl],
                        "postgres": int(pg_cnt),
                    }
    finally:
        sconn.close()

    return stats


def main() -> int:
    default_sqlite = os.environ.get("CV_MATCHER_DB", str(BACKEND_DIR / "cv_matcher.db"))
    if not Path(default_sqlite).is_absolute():
        default_sqlite = str(BACKEND_DIR / default_sqlite)

    parser = argparse.ArgumentParser(description="Di chuyển dữ liệu CV-JD Matcher từ SQLite sang PostgreSQL.")
    parser.add_argument("--sqlite", default=default_sqlite, help="Đường dẫn tới file cv_matcher.db")
    parser.add_argument("--pg", default=None, help="Chuỗi kết nối PostgreSQL (mặc định lấy từ DATABASE_URL)")
    args = parser.parse_args()

    stats = migrate_sqlite_to_postgres(args.sqlite, args.pg)
    print(f"Đã di chuyển thành công dữ liệu từ '{args.sqlite}' sang PostgreSQL:")
    print(f"{'Bảng':<15} | {'SQLite':>8} | {'Đã chèn/cập nhật':>16} | {'Tổng trên Postgres':>18}")
    print("-" * 66)
    for tbl, item in stats.items():
        print(f"{tbl:<15} | {item['sqlite']:>8} | {item['migrated']:>16} | {item['postgres']:>18}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
