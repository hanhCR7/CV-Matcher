from __future__ import annotations

from contextlib import asynccontextmanager
import json
import logging
import os
import time
import uuid

from dotenv import load_dotenv

# Load .env variables before other imports/app initialization
load_dotenv()

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

from .api.admin_routes import audit_router, router as users_router
from .api.auth_routes import router as auth_router
from .api.candidate_routes import router as candidates_router, upload_candidates
from .api.job_routes import create_job_from_file, router as jobs_router
from .core import db
from .job import queue as upload_queue, storage

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("cv-jd-matcher")


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    db.open_pool()
    storage.init_db()
    upload_queue.start_workers()
    try:
        yield
    finally:
        upload_queue.stop_workers()
        db.close_pool()


def cors_origins() -> list[str]:
    """Chỉ cho đúng địa chỉ giao diện gọi API trực tiếp (không dùng `*`).

    Giao diện Next.js gọi qua proxy `/api` cùng origin nên thực tế không cần CORS; danh sách này
    chỉ phục vụ trường hợp gọi thẳng backend. Đặt CORS_ORIGINS="" để tắt hoàn toàn.
    """
    raw = os.environ.get("CORS_ORIGINS")
    if raw is None:
        raw = "http://localhost:3000,http://127.0.0.1:3000"
    return [o.strip().rstrip("/") for o in raw.split(",") if o.strip() and o.strip() != "*"]


app = FastAPI(title="CV-JD Matcher", version="1.0.0", lifespan=_lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "X-CSRF-Token"],
)


@app.middleware("http")
async def _request_logging_middleware(request: Request, call_next):
    """Gắn `X-Request-ID` và ghi log JSON có cấu trúc (độ trễ ms) cho các request API."""
    request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
    start = time.perf_counter()
    response = await call_next(request)
    duration_ms = round((time.perf_counter() - start) * 1000.0, 1)
    response.headers["X-Request-ID"] = request_id
    if request.url.path.startswith("/api/") and request.url.path != "/api/health":
        logger.info(
            json.dumps(
                {
                    "event": "http_request",
                    "request_id": request_id,
                    "method": request.method,
                    "path": request.url.path,
                    "status": response.status_code,
                    "duration_ms": duration_ms,
                },
                ensure_ascii=False,
            )
        )
    return response

app.include_router(auth_router)
app.include_router(users_router)
app.include_router(audit_router)
app.include_router(jobs_router)
app.include_router(candidates_router)


@app.get("/api/health", tags=["system"])
def health():
    db_ok = db.ping()
    if not db_ok:
        raise HTTPException(503, "Không kết nối được cơ sở dữ liệu PostgreSQL.")
    return {
        "status": "ok",
        "database_available": True,
        "embedding_model_available": _embedding_status(),
    }


def _embedding_status() -> bool:
    try:
        from .matching import embeddings

        return embeddings.is_available()
    except Exception:
        return False
