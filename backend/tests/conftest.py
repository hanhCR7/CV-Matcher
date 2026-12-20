"""Shared fixtures. No test here touches the network, OpenAI, or the real
sentence-transformers model: everything external is replaced with fakes."""
from __future__ import annotations

from datetime import datetime, timezone
import os
from urllib.parse import urlparse, urlunparse

import psycopg
import pytest
from fastapi.testclient import TestClient

from app.auth.user_store import User
from app.core import db, mailer
from app.core.models import MatchResult, ParsedCV, ParsedJob
from app.core.permissions import get_current_user
from app.document import extractor
from app.job import storage
from app.matching import embeddings

TEST_ADMIN = User(id="test-admin", email="admin@example.com", name="Admin", role="admin",
                  password_hash=None, google_sub=None, is_active=True,
                  created_at=datetime.now(timezone.utc))


@pytest.fixture(autouse=True)
def _block_real_openai(monkeypatch):
    """Safety net: no test may reach the real OpenAI API, even if OPENAI_API_KEY
    is set on the developer's machine (app.main loads backend/.env on import)."""

    def _blocked(*args, **kwargs):
        raise RuntimeError("Real OpenAI client is blocked in tests; fake it instead.")

    monkeypatch.setattr(extractor, "_client", None)
    monkeypatch.setattr(extractor, "OpenAI", _blocked)


@pytest.fixture(autouse=True)
def _block_real_smtp(monkeypatch):
    """Safety net: isolate tests from developer's SMTP_HOST in backend/.env and block real SMTP sockets."""

    def _blocked_smtp(*args, **kwargs):
        raise RuntimeError("Real SMTP connection is blocked in tests; fake mailer.send_email instead.")

    monkeypatch.delenv("SMTP_HOST", raising=False)
    monkeypatch.delenv("RESEND_API_KEY", raising=False)
    monkeypatch.delenv("REQUIRE_EMAIL_VERIFICATION", raising=False)
    monkeypatch.delenv("REQUIRE_LOGIN_OTP", raising=False)
    monkeypatch.setattr(mailer.smtplib, "SMTP", _blocked_smtp)
    monkeypatch.setattr(mailer.smtplib, "SMTP_SSL", _blocked_smtp)
    monkeypatch.setattr(mailer, "_post_resend", _blocked_smtp)


DEFAULT_TEST_DATABASE_URL = "postgresql://cvmatcher:cvmatcher@localhost:5433/cv_matcher_test"


def _resolve_test_database_url() -> str:
    url = db.normalize_dsn(os.environ.get("TEST_DATABASE_URL", DEFAULT_TEST_DATABASE_URL))
    db_name = urlparse(url).path.lstrip("/")
    if not db_name.endswith("_test"):
        raise RuntimeError(
            f"TEST_DATABASE_URL phải trỏ vào database kết thúc bằng '_test' để tránh xóa nhầm dữ liệu thật (hiện tại: {db_name!r})."
        )
    return url


@pytest.fixture(scope="session")
def _postgres_test_schema():
    """Đảm bảo database kiểm thử `*_test` tồn tại và đã khởi tạo đủ bảng một lần cho cả phiên pytest."""
    test_url = _resolve_test_database_url()
    parsed = urlparse(test_url)
    test_db_name = parsed.path.lstrip("/")
    admin_url = urlunparse(parsed._replace(path="/postgres"))

    with psycopg.connect(admin_url, autocommit=True) as conn:
        exists = conn.execute("SELECT 1 FROM pg_database WHERE datname = %s", (test_db_name,)).fetchone()
        if not exists:
            conn.execute(f'CREATE DATABASE "{test_db_name}"')

    prev_db_url = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = test_url
    db.open_pool(test_url)
    storage.init_db()
    try:
        yield test_url
    finally:
        db.close_pool()
        if prev_db_url is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = prev_db_url


@pytest.fixture
def tmp_db(_postgres_test_schema, monkeypatch):
    """Trỏ ứng dụng vào database kiểm thử PostgreSQL và làm sạch dữ liệu trước mỗi bài test."""
    monkeypatch.setenv("DATABASE_URL", _postgres_test_schema)
    db.open_pool(_postgres_test_schema)
    with db.get_conn() as conn:
        conn.execute("TRUNCATE TABLE upload_jobs, candidates, jobs, audit_logs, email_otps, users CASCADE")
    return _postgres_test_schema


@pytest.fixture
def no_embedding_model(monkeypatch):
    """Force the offline fallback path (embedding model unavailable)."""
    monkeypatch.setattr(embeddings, "_get_model", lambda: None)


@pytest.fixture
def sample_job() -> ParsedJob:
    return ParsedJob(
        title="Backend Developer",
        seniority_level="Mid",
        required_skills=["Python", "Docker"],
        preferred_skills=["Kubernetes"],
        min_years_experience=3,
        summary="Build APIs.",
    )


@pytest.fixture
def sample_cv() -> ParsedCV:
    return ParsedCV(
        full_name="Nguyen Van A",
        email="a@example.com",
        total_years_experience=4,
        skills=["Python", "SQL"],
        summary="Backend engineer.",
    )


def make_match(final_score: float = 50.0, **overrides) -> MatchResult:
    data = dict(embedding_score=50.0, llm_score=50.0, final_score=final_score)
    data.update(overrides)
    return MatchResult(**data)


@pytest.fixture
def client(tmp_db, monkeypatch):
    """FastAPI test client with a temp DB and the embedding health check stubbed."""
    from app.main import app

    monkeypatch.setattr(embeddings, "is_available", lambda: False)
    # Mặc định các test xử lý upload ngay trong request (không chạy worker nền) để kết quả xác định.
    monkeypatch.setenv("UPLOAD_MODE", "inline")
    # Các test API về job/ứng viên chạy dưới quyền một admin giả (không cần đăng nhập thật).
    app.dependency_overrides[get_current_user] = lambda: TEST_ADMIN
    try:
        with TestClient(app) as c:
            yield c
    finally:
        app.dependency_overrides.pop(get_current_user, None)
