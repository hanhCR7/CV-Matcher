"""Hàng đợi upload CV bất đồng bộ dựa trên bảng PostgreSQL `upload_jobs`.

- API chỉ lưu file vào hàng đợi rồi trả về ngay (HTTP 202); worker nền xử lý
  (đọc file -> trích xuất LLM -> embedding -> LLM chấm điểm -> lưu ứng viên).
- Nhiều worker/tiến trình an toàn nhờ `SELECT ... FOR UPDATE SKIP LOCKED`.
- Trạng thái nằm trong DB nên sống sót qua restart; job `processing` bị treo sẽ tự được đưa về `queued`.
- `UPLOAD_MODE=inline` xử lý ngay trong request (dùng cho test / dev), mặc định `async`.

Biến môi trường: UPLOAD_MODE, UPLOAD_WORKERS (mặc định 2), UPLOAD_MAX_ATTEMPTS (2),
UPLOAD_MAX_BYTES (15MB), UPLOAD_STALE_SECONDS (600), UPLOAD_RETENTION_DAYS (7).
"""
from __future__ import annotations

import logging
import os
import threading
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Mapping

from psycopg import errors as pg_errors
from pydantic import ValidationError

from ..core import db
from ..core.models import CandidateOut, UploadJobOut
from ..document import extractor, parser
from ..matching import matcher, safety, talent_pool
from . import object_storage, storage

logger = logging.getLogger("cv-jd-matcher")

QUEUED, PROCESSING, DONE, FAILED = "queued", "processing", "done", "failed"

# Lỗi do chính file/nội dung hoặc vị trí đã bị xóa (thử lại cũng vô ích) -> thất bại ngay, không retry.
_PERMANENT_ERRORS = (parser.UnsupportedFileType, ValueError, ValidationError, pg_errors.ForeignKeyViolation)

_stop = threading.Event()
_wake = threading.Event()
_threads: list[threading.Thread] = []


# ------------------------------------------------------------------ config ---

def mode() -> str:
    return "inline" if os.environ.get("UPLOAD_MODE", "async").strip().lower() == "inline" else "async"


def _int_env(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, "").strip() or default)
    except ValueError:
        return default


def max_attempts() -> int:
    return max(1, _int_env("UPLOAD_MAX_ATTEMPTS", 2))


def max_bytes() -> int:
    return max(1, _int_env("UPLOAD_MAX_BYTES", 15 * 1024 * 1024))


def worker_count() -> int:
    return max(0, _int_env("UPLOAD_WORKERS", 2))


# ----------------------------------------------------------------- storage ---

def _now() -> datetime:
    return datetime.now(timezone.utc)


def _row_to_upload(row: Mapping[str, Any]) -> UploadJobOut:
    return UploadJobOut(
        id=row["id"],
        job_id=row["job_id"],
        filename=row["filename"],
        status=row["status"],
        attempts=row["attempts"],
        error=row["error"] or "",
        candidate_id=row["candidate_id"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


_PUBLIC_COLS = "id, job_id, owner_id, filename, status, attempts, error, candidate_id, created_at, updated_at"


def enqueue(job_id: str, owner_id: str | None, filename: str, content: bytes) -> UploadJobOut:
    """Đưa 1 file vào hàng đợi; file sai định dạng / quá lớn / rỗng bị ghi nhận `failed` ngay."""
    upload_id = str(uuid.uuid4())
    error = ""
    if not parser.is_supported_filename(filename):
        error = parser.unsupported_file_message(filename)
    elif not content:
        error = "File rỗng."
    elif len(content) > max_bytes():
        error = f"File vượt quá giới hạn {max_bytes() // (1024 * 1024)}MB."
    status = FAILED if error else QUEUED
    with db.get_conn() as conn:
        row = conn.execute(
            f"""INSERT INTO upload_jobs (id, job_id, owner_id, filename, content, status, error)
                VALUES (%s, %s, %s, %s, %s, %s, %s) RETURNING {_PUBLIC_COLS}""",
            (upload_id, job_id, owner_id, filename, None if error else content, status, error),
        ).fetchone()
    assert row is not None
    if status == QUEUED:
        _wake.set()
    return _row_to_upload(row)


def get_upload(upload_id: str) -> tuple[UploadJobOut, str | None] | None:
    """Trả về (upload, owner_id) hoặc None."""
    with db.get_conn() as conn:
        row = conn.execute(f"SELECT {_PUBLIC_COLS} FROM upload_jobs WHERE id = %s", (upload_id,)).fetchone()
    return (_row_to_upload(row), row["owner_id"]) if row else None


def list_uploads(job_id: str, owner_id: str | None = None, limit: int = 200) -> list[UploadJobOut]:
    sql = f"SELECT {_PUBLIC_COLS} FROM upload_jobs WHERE job_id = %s"
    params: list[Any] = [job_id]
    if owner_id is not None:
        sql += " AND owner_id = %s"
        params.append(owner_id)
    sql += " ORDER BY created_at DESC, id LIMIT %s"
    params.append(limit)
    with db.get_conn() as conn:
        rows = conn.execute(sql, params).fetchall()
    return [_row_to_upload(r) for r in rows]


def claim(upload_id: str | None = None) -> dict[str, Any] | None:
    """Nhận 1 file `queued` (tuỳ chọn: đúng id cho chế độ inline) và chuyển sang `processing`."""
    where = "status = 'queued'" + (" AND id = %(id)s" if upload_id else "")
    with db.get_conn() as conn:
        return conn.execute(
            f"""UPDATE upload_jobs SET status = 'processing', attempts = attempts + 1, updated_at = NOW()
                WHERE id = (SELECT id FROM upload_jobs WHERE {where}
                            ORDER BY created_at, id FOR UPDATE SKIP LOCKED LIMIT 1)
                RETURNING id, job_id, owner_id, filename, content, attempts""",
            {"id": upload_id},
        ).fetchone()


def _finish(upload_id: str, status: str, error: str = "", candidate_id: str | None = None) -> UploadJobOut | None:
    with db.get_conn() as conn:
        row = conn.execute(
            f"""UPDATE upload_jobs SET status = %s, error = %s, candidate_id = %s, content = NULL,
                       updated_at = NOW()
                WHERE id = %s RETURNING {_PUBLIC_COLS}""",
            (status, error, candidate_id, upload_id),
        ).fetchone()
    return _row_to_upload(row) if row else None


def _requeue(upload_id: str, error: str) -> None:
    with db.get_conn() as conn:
        conn.execute(
            "UPDATE upload_jobs SET status = 'queued', error = %s, updated_at = NOW() WHERE id = %s",
            (error, upload_id),
        )
    _wake.set()


def recover_stale(stale_seconds: int | None = None) -> int:
    """Đưa các file `processing` bị treo (worker chết giữa chừng) về `queued`; trả về số file."""
    seconds = _int_env("UPLOAD_STALE_SECONDS", 600) if stale_seconds is None else stale_seconds
    cutoff = _now() - timedelta(seconds=seconds)
    with db.get_conn() as conn:
        cur = conn.execute(
            """UPDATE upload_jobs SET status = 'queued', updated_at = NOW()
               WHERE status = 'processing' AND updated_at < %s AND content IS NOT NULL""",
            (cutoff,),
        )
        return cur.rowcount or 0


def purge_finished(retention_days: int | None = None) -> int:
    days = _int_env("UPLOAD_RETENTION_DAYS", 7) if retention_days is None else retention_days
    cutoff = _now() - timedelta(days=days)
    with db.get_conn() as conn:
        cur = conn.execute(
            "DELETE FROM upload_jobs WHERE status IN ('done', 'failed') AND updated_at < %s", (cutoff,)
        )
        return cur.rowcount or 0


# ---------------------------------------------------------------- pipeline ---

def process_cv(job_id: str, filename: str, content: bytes, owner_id: str | None) -> CandidateOut:
    """Đọc CV -> trích xuất -> đối chiếu -> lưu ứng viên. Ném exception nếu thất bại."""
    job = storage.get_job(job_id)
    if job is None:
        raise ValueError("Vị trí tuyển dụng không còn tồn tại.")
    raw_text = parser.extract_text(filename, content)
    parsed_cv = extractor.extract_cv(raw_text)
    match_result = matcher.match_cv_to_job(parsed_cv, job.parsed)
    if job.embedding_weight != matcher.DEFAULT_EMBEDDING_WEIGHT:
        match_result = matcher.recompute_match_score(match_result, job.embedding_weight)
    # Quét cả văn bản gốc (kể cả chữ ẩn/OCR) vì bước trích xuất có thể đã lọc mất câu tấn công.
    match_result = matcher.add_warnings(
        match_result,
        [safety.injection_warning(safety.detect_injection(raw_text), source="văn bản CV gốc")],
    )
    embedding_vec = talent_pool.compute_profile_vector(parsed_cv)
    cand = storage.add_candidate(
        job_id,
        filename,
        parsed_cv,
        match_result,
        owner_id=owner_id,
        consent_at=_now(),
        embedding=embedding_vec,
    )
    if object_storage.is_enabled():
        key = object_storage.build_key(job_id, cand.id, filename)
        if object_storage.put_bytes(key, content):
            storage.set_candidate_storage_key(cand.id, key)
            cand = cand.model_copy(update={"storage_key": key})
    return cand


def process_claimed(row: Mapping[str, Any]) -> UploadJobOut | None:
    """Xử lý 1 file đã claim; cập nhật trạng thái done / retry / failed (trả None nếu vị trí đã bị xóa)."""
    upload_id = row["id"]
    name = row["filename"]
    try:
        cand = process_cv(row["job_id"], name, bytes(row["content"] or b""), row["owner_id"])
    except Exception as exc:  # noqa: BLE001 - mọi lỗi đều phải được ghi vào trạng thái, không làm chết worker
        permanent = isinstance(exc, _PERMANENT_ERRORS)
        message = str(exc) or exc.__class__.__name__
        if not permanent and row["attempts"] < max_attempts():
            logger.warning("Upload %s (%s) lỗi tạm thời, sẽ thử lại: %s", upload_id, name, message)
            _requeue(upload_id, message)
            found = get_upload(upload_id)
            return found[0] if found else None
        logger.exception("Failed to process %s", name)
        return _finish(upload_id, FAILED, message)
    return _finish(upload_id, DONE, candidate_id=cand.id)


def process_one(upload_id: str | None = None) -> UploadJobOut | None:
    row = claim(upload_id)
    if row is None:
        return None
    return process_claimed(row)


# ----------------------------------------------------------------- workers ---

def _worker_loop(index: int) -> None:
    logger.info("Upload worker %d started", index)
    ticks = 0
    while not _stop.is_set():
        try:
            handled = process_one()
            if handled is not None:
                continue
            ticks += 1
            if index == 0 and ticks % 30 == 0:  # ~mỗi 30 chu kỳ rảnh: dọn việc treo + bản ghi cũ
                recover_stale()
                purge_finished()
        except Exception:  # noqa: BLE001 - lỗi DB tạm thời không được làm chết worker
            logger.exception("Upload worker %d gặp lỗi, thử lại sau", index)
            _stop.wait(2.0)
            continue
        _wake.wait(timeout=1.0)
        _wake.clear()
    logger.info("Upload worker %d stopped", index)


def start_workers() -> None:
    """Khởi động worker nền (gọi trong lifespan). Bỏ qua nếu mode=inline hoặc UPLOAD_WORKERS=0."""
    if _threads or mode() == "inline" or worker_count() == 0:
        return
    try:
        recovered = recover_stale()  # chỉ việc quá hạn; không đụng việc của tiến trình khác đang chạy
        if recovered:
            logger.info("Đã đưa %d file upload bị treo về hàng đợi", recovered)
    except Exception:  # noqa: BLE001
        logger.exception("Không khôi phục được hàng đợi upload")
    _stop.clear()
    for i in range(worker_count()):
        t = threading.Thread(target=_worker_loop, args=(i,), name=f"upload-worker-{i}", daemon=True)
        t.start()
        _threads.append(t)


def stop_workers(timeout: float = 5.0) -> None:
    _stop.set()
    _wake.set()
    for t in _threads:
        t.join(timeout=timeout)
    _threads.clear()
