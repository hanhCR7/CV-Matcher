from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile

from ..auth import user_store
from ..core import audit
from ..core.models import (
    CreateJobRequest,
    JobOut,
    UpdateJobWeightsRequest,
    UpdateJobWeightsResponse,
)
from ..core.permissions import (
    ensure_can_modify_job,
    get_current_user,
    require_writer,
)
from ..document import extractor, parser
from ..job import queue as upload_queue, storage

logger = logging.getLogger("cv-jd-matcher")

router = APIRouter(tags=["jobs"])


@router.post("/api/jobs", response_model=JobOut)
def create_job(payload: CreateJobRequest, user: user_store.User = Depends(require_writer)):
    if not payload.raw_text.strip():
        raise HTTPException(400, "Nội dung JD không được để trống.")
    try:
        parsed = extractor.extract_job(payload.raw_text)
    except Exception as exc:
        logger.exception("JD extraction failed")
        raise HTTPException(502, f"Lỗi khi trích xuất JD: {exc}") from exc
    title = payload.title or parsed.title or "Untitled position"
    return storage.create_job(title, payload.raw_text, parsed, owner_id=user.id)


# NOTE: the upload handlers use plain `def`, not `async def`, on purpose.
# They call blocking code (LLM, embeddings, PostgreSQL pool). FastAPI runs sync
# handlers in a threadpool, so a slow upload doesn't stall every other request.
@router.post("/api/jobs/upload", response_model=JobOut)
def create_job_from_file(file: UploadFile = File(...), user: user_store.User = Depends(require_writer)):
    limit = upload_queue.max_bytes()
    content = file.file.read(limit + 1)
    if not content:
        raise HTTPException(400, "File JD rỗng.")
    if len(content) > limit:
        raise HTTPException(413, f"File JD vượt quá giới hạn {limit // (1024 * 1024)}MB.")
    try:
        raw_text = parser.extract_text(file.filename, content)
    except (parser.UnsupportedFileType, ValueError) as exc:
        raise HTTPException(400, str(exc)) from exc
    try:
        parsed = extractor.extract_job(raw_text)
    except Exception as exc:
        logger.exception("JD extraction failed")
        raise HTTPException(502, f"Lỗi khi trích xuất JD: {exc}") from exc
    return storage.create_job(parsed.title or file.filename, raw_text, parsed, owner_id=user.id)


@router.get("/api/jobs", response_model=list[JobOut])
def get_jobs(_user: user_store.User = Depends(get_current_user)):
    return storage.list_jobs()


@router.get("/api/jobs/{job_id}", response_model=JobOut)
def get_job(job_id: str, _user: user_store.User = Depends(get_current_user)):
    job = storage.get_job(job_id)
    if job is None:
        raise HTTPException(404, "Không tìm thấy job.")
    return job


@router.delete("/api/jobs/{job_id}")
def remove_job(job_id: str, user: user_store.User = Depends(get_current_user)):
    job = storage.get_job(job_id)
    if job is None:
        raise HTTPException(404, "Không tìm thấy job.")
    ensure_can_modify_job(user, job)
    storage.delete_job(job_id)
    audit.record(
        "job.delete",
        actor=user,
        target_id=job_id,
        target_label=job.title,
        detail=f"Xóa vị trí ({job.candidate_count} CV)",
    )
    return {"ok": True}


@router.patch("/api/jobs/{job_id}/weights", response_model=UpdateJobWeightsResponse)
def update_job_scoring_weights(
    job_id: str,
    payload: UpdateJobWeightsRequest,
    user: user_store.User = Depends(get_current_user),
):
    job = storage.get_job(job_id)
    if job is None:
        raise HTTPException(404, "Không tìm thấy job.")
    ensure_can_modify_job(user, job)

    new_w = payload.embedding_weight
    if not (0 <= new_w <= 100):
        raise HTTPException(400, "Tỷ lệ trọng số kỹ năng phải nằm trong khoảng 0–100%.")

    old_w = job.embedding_weight
    result = storage.update_job_weights(job_id, new_w)
    if result is None:
        raise HTTPException(404, "Không tìm thấy job.")
    updated_job, updated_candidates = result

    if new_w != old_w:
        audit.record(
            "job.weights_change",
            actor=user,
            target_id=job_id,
            target_label=job.title,
            detail=(
                f"Đổi tỷ lệ Kỹ năng/AI: {old_w}%/{100 - old_w}% -> "
                f"{new_w}%/{100 - new_w}% (tính lại {len(updated_candidates)} hồ sơ)"
            ),
        )
    return UpdateJobWeightsResponse(job=updated_job, candidates=updated_candidates)
