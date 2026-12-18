"""Quản lý Connection Pool đồng bộ cho PostgreSQL (psycopg v3)."""
from __future__ import annotations

import os
import threading
from contextlib import contextmanager
from typing import Any, Iterator

import psycopg
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

DEFAULT_DATABASE_URL = "postgresql://cvmatcher:cvmatcher@localhost:5433/cv_matcher"

_pool: ConnectionPool[psycopg.Connection[dict[str, Any]]] | None = None
_pool_dsn: str | None = None
_pool_lock = threading.Lock()


def normalize_dsn(dsn: str) -> str:
    cleaned = dsn.strip()
    if cleaned.startswith("postgres://"):
        return "postgresql://" + cleaned[len("postgres://"):]
    return cleaned


def get_database_url() -> str:
    raw = os.environ.get("DATABASE_URL", "").strip()
    return normalize_dsn(raw or DEFAULT_DATABASE_URL)


def open_pool(dsn: str | None = None) -> ConnectionPool[psycopg.Connection[dict[str, Any]]]:
    """Mở (hoặc tái sử dụng) ConnectionPool tới `DATABASE_URL` hiện hành.
    Nếu URL thay đổi (ví dụ trong pytest), pool cũ được đóng an toàn trước khi mở pool mới.
    """
    global _pool, _pool_dsn
    target_dsn = normalize_dsn(dsn or get_database_url())
    if _pool is not None and not _pool.closed and _pool_dsn == target_dsn:
        return _pool

    with _pool_lock:
        if _pool is not None and not _pool.closed and _pool_dsn == target_dsn:
            return _pool
        if _pool is not None and not _pool.closed:
            _pool.close()

        min_size = max(1, int(os.environ.get("DB_POOL_MIN_SIZE", "1")))
        max_size = max(min_size, int(os.environ.get("DB_POOL_MAX_SIZE", "10")))
        _pool = ConnectionPool(
            conninfo=target_dsn,
            min_size=min_size,
            max_size=max_size,
            kwargs={"row_factory": dict_row},
            open=True,
        )
        _pool_dsn = target_dsn
        return _pool


def close_pool() -> None:
    global _pool, _pool_dsn
    with _pool_lock:
        if _pool is not None and not _pool.closed:
            _pool.close()
        _pool = None
        _pool_dsn = None


@contextmanager
def get_conn() -> Iterator[psycopg.Connection[dict[str, Any]]]:
    """Lấy 1 kết nối từ pool và bọc trong giao dịch nguyên tử (tự commit hoặc rollback)."""
    pool = open_pool()
    with pool.connection() as conn:
        with conn.transaction():
            yield conn


def ping() -> bool:
    try:
        with get_conn() as conn:
            conn.execute("SELECT 1")
        return True
    except Exception:
        return False
