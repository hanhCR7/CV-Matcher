from __future__ import annotations

import asyncio
import json
import logging
from concurrent.futures import ThreadPoolExecutor

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from fastapi.responses import StreamingResponse

from ..auth import user_store
from ..candidate import exporter, interview
from ..core import audit, mailer
from ..core.models import (
    CANDIDATE_STATUSES,
    AutoTriageRequest,
    AutoTriageResponse,
    BatchEmailFailure,
    CandidateFileUrlOut,
    CandidateOut,
    TalentPoolMatch,
    UpdateCandidateRequest,
    UploadError,
    UploadJobOut,
    UploadResponse,
)
from ..core.permissions import (
    can_modify_job,
    ensure_can_modify_candidate,
    ensure_can_modify_job,
    get_current_user,
    require_writer,
)
from ..job import object_storage, queue as upload_queue, storage
from ..matching import pii, talent_pool

logger = logging.getLogger("cv-jd-matcher")

router = APIRouter(tags=["candidates"])


@router.post("/api/jobs/{job_id}/candidates", response_model=UploadResponse)
def upload_candidates(
    job_id: str,
    response: Response,
    files: list[UploadFile] = File(...),
    consent_accepted: bool = Form(default=True),
    user: user_store.User = Depends(get_current_user),
):
    """Nhận CV vào hàng đợi xử lý nền (HTTP 202); client polling `GET /api/jobs/{id}/uploads`.

    `UPLOAD_MODE=inline` xử lý ngay trong request và trả `candidates`/`errors` như trước (HTTP 200).
    """
    job = storage.get_job(job_id)
    if job is None:
        raise HTTPException(404, "Không tìm thấy job.")
    if pii.is_consent_required() and not consent_accepted:
        raise HTTPException(
            400,
            "Vui lòng xác nhận đồng ý xử lý dữ liệu cá nhân bằng AI trước khi nộp CV.",
        )
    # Mọi tài khoản đã đăng nhập đều được nộp CV; chủ job / admin xem và xóa được tất cả,
    # người khác chỉ xem và xóa được CV do chính mình tải lên.

    limit = upload_queue.max_bytes()
    uploads: list[UploadJobOut] = []
    for file in files:
        name = file.filename or "(không tên)"
        content = file.file.read(limit + 1)  # đọc dư 1 byte để phát hiện file quá lớn mà không nạp hết vào RAM
        uploads.append(upload_queue.enqueue(job_id, user.id, name, content))

    if upload_queue.mode() == "async":
        response.status_code = 202
        return UploadResponse(uploads=uploads)

    # Chế độ inline: xử lý tuần tự ngay trong request (thử đủ số lần tối đa để không bỏ sót bản ghi queued/BYTEA).
    candidates = []
    errors: list[UploadError] = []
    for i, up in enumerate(uploads):
        while up.status == upload_queue.QUEUED:
            processed = upload_queue.process_one(up.id)
            if processed is None:
                break
            up = processed
            uploads[i] = up
        cand = storage.get_candidate(up.candidate_id) if up.candidate_id else None
        if cand is not None:
            candidates.append(cand)
        else:
            errors.append(UploadError(filename=up.filename, detail=up.error or "Xử lý thất bại."))

    if errors and not candidates:
        details = "\n".join(f"{e.filename}: {e.detail}" for e in errors)
        raise HTTPException(422, "Không xử lý được file nào.\n" + details)

    return UploadResponse(uploads=uploads, candidates=candidates, errors=errors)


@router.get("/api/jobs/{job_id}/uploads", response_model=list[UploadJobOut])
def list_job_uploads(job_id: str, user: user_store.User = Depends(get_current_user)):
    """Trạng thái xử lý CV trong hàng đợi (chủ job/admin thấy tất cả, người khác chỉ thấy file của mình)."""
    job = storage.get_job(job_id)
    if job is None:
        raise HTTPException(404, "Không tìm thấy job.")
    if can_modify_job(user, job):
        return upload_queue.list_uploads(job_id)
    return upload_queue.list_uploads(job_id, owner_id=user.id)


@router.get("/api/jobs/{job_id}/uploads/stream")
async def stream_job_uploads(job_id: str, user: user_store.User = Depends(get_current_user)):
    """Luồng Server-Sent Events (SSE) đẩy tiến độ hàng đợi upload CV theo thời gian thực."""
    job = storage.get_job(job_id)
    if job is None:
        raise HTTPException(404, "Không tìm thấy job.")
    owner_scope = None if can_modify_job(user, job) else user.id

    async def _event_gen():
        for _ in range(200):  # tối đa ~5 phút (200 * 1.5s)
            items = upload_queue.list_uploads(job_id, owner_id=owner_scope)
            payload = [u.model_dump(mode="json") for u in items]
            yield f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"
            if not items or all(u.status in (upload_queue.DONE, upload_queue.FAILED) for u in items):
                yield "event: done\ndata: {}\n\n"
                return
            await asyncio.sleep(1.5)

    return StreamingResponse(
        _event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/api/uploads/{upload_id}", response_model=UploadJobOut)
def get_upload_status(upload_id: str, user: user_store.User = Depends(get_current_user)):
    found = upload_queue.get_upload(upload_id)
    if found is None:
        raise HTTPException(404, "Không tìm thấy tác vụ upload.")
    upload, owner_id = found
    job = storage.get_job(upload.job_id)
    if owner_id != user.id and (job is None or not can_modify_job(user, job)):
        raise HTTPException(404, "Không tìm thấy tác vụ upload.")
    return upload


@router.get("/api/candidates/by-job", response_model=dict[str, list[CandidateOut]])
def get_managed_candidates_by_job(user: user_store.User = Depends(require_writer)):
    """Trả về danh sách ứng viên gom theo `job_id` cho các vị trí người dùng quản lý (1 query cho Dashboard)."""
    if user.role == "admin":
        return storage.list_candidates_by_managed_jobs(owner_id=None)
    return storage.list_candidates_by_managed_jobs(owner_id=user.id)


@router.get("/api/jobs/{job_id}/candidates", response_model=list[CandidateOut])
def get_candidates(job_id: str, user: user_store.User = Depends(get_current_user)):
    job = storage.get_job(job_id)
    if job is None:
        raise HTTPException(404, "Không tìm thấy job.")
    if can_modify_job(user, job):
        return storage.list_candidates(job_id)
    # Ứng viên chỉ xem được CV của chính mình và KHÔNG nhìn thấy ghi chú / bộ câu hỏi phỏng vấn nội bộ của HR.
    own = storage.list_candidates(job_id, owner_id=user.id)
    return [c.model_copy(update={"recruiter_note": "", "interview_guide": None}) for c in own]


@router.get("/api/jobs/{job_id}/candidates/export")
def export_candidates_csv(
    job_id: str,
    status: str | None = None,
    user: user_store.User = Depends(get_current_user),
):
    job = storage.get_job(job_id)
    if job is None:
        raise HTTPException(404, "Không tìm thấy job.")
    ensure_can_modify_job(user, job)
    if status is not None and status not in CANDIDATE_STATUSES:
        raise HTTPException(400, f"Trạng thái lọc không hợp lệ. Chọn một trong: {', '.join(CANDIDATE_STATUSES)}.")

    all_candidates = storage.list_candidates(job_id)
    filename, csv_content = exporter.build_candidates_csv(job, all_candidates, status_filter=status)
    return Response(
        content=csv_content.encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/api/jobs/{job_id}/candidates/auto-triage", response_model=AutoTriageResponse)
def auto_triage_job_candidates(
    job_id: str,
    payload: AutoTriageRequest,
    user: user_store.User = Depends(get_current_user),
):
    job = storage.get_job(job_id)
    if job is None:
        raise HTTPException(404, "Không tìm thấy job.")
    ensure_can_modify_job(user, job)

    sf = payload.shortlist_from
    rb = payload.reject_below
    batch_existing_only = bool(payload.notify_shortlist and payload.include_existing_shortlist)
    if sf is None and rb is None and not batch_existing_only:
        raise HTTPException(400, "Cần chọn ít nhất một quy tắc sàng lọc.")
    if sf is not None and not (0 <= sf <= 100):
        raise HTTPException(400, "Ngưỡng Shortlist phải nằm trong khoảng 0–100.")
    if rb is not None and not (0 <= rb <= 100):
        raise HTTPException(400, "Ngưỡng Từ chối phải nằm trong khoảng 0–100.")
    if sf is not None and rb is not None and rb > sf:
        raise HTTPException(400, "Ngưỡng Từ chối không được lớn hơn ngưỡng Shortlist.")

    want_shortlist_mail = bool(payload.notify_shortlist and (sf is not None or payload.include_existing_shortlist))
    want_reject_mail = bool(payload.notify_reject and rb is not None)
    if (want_shortlist_mail or want_reject_mail) and not mailer.is_configured():
        raise HTTPException(503, "Hệ thống chưa cấu hình máy chủ gửi email (SMTP).")

    shortlisted_ids, rejected_ids, candidates = storage.auto_triage_candidates(
        job_id,
        shortlist_from=sf,
        reject_below=rb,
    )
    shortlisted_count = len(shortlisted_ids)
    rejected_count = len(rejected_ids)

    emailed_shortlist_count = 0
    emailed_reject_count = 0
    skipped_no_email_count = 0
    skipped_warning_count = 0
    skipped_already_notified_count = 0
    email_failures: list[BatchEmailFailure] = []

    if want_shortlist_mail or want_reject_mail:
        target_candidates: list[CandidateOut] = []
        for c in candidates:
            if want_shortlist_mail and (
                c.id in shortlisted_ids or (payload.include_existing_shortlist and c.status == "shortlisted")
            ):
                target_candidates.append(c)
            elif want_reject_mail and c.id in rejected_ids:
                target_candidates.append(c)

        selected_id_set = set(payload.notify_candidate_ids) if payload.notify_candidate_ids is not None else None
        to_send: list[tuple[CandidateOut, str]] = []
        for c in target_candidates:
            email = mailer.normalize_recipient_email(c.contact_email, c.parsed.email)
            if not email:
                skipped_no_email_count += 1
                continue
            if c.last_notified_status == c.status:
                skipped_already_notified_count += 1
                continue
            has_warnings = bool(c.match.warnings)
            if selected_id_set is not None:
                selected = c.id in selected_id_set
                if not selected and has_warnings:
                    skipped_warning_count += 1
            else:
                if has_warnings:
                    selected = False
                    skipped_warning_count += 1
                else:
                    selected = True
            if selected:
                to_send.append((c, email))

        def _send_one(item: tuple[CandidateOut, str]) -> tuple[CandidateOut, str, Exception | None]:
            cand_item, to_addr = item
            custom_msg = (
                (payload.shortlist_email_message or "")
                if cand_item.status == "shortlisted"
                else (payload.reject_email_message or "")
            )
            try:
                mailer.send_candidate_status_email(
                    to_email=to_addr,
                    candidate_name=cand_item.parsed.full_name or cand_item.filename,
                    job_title=job.title,
                    status=cand_item.status,
                    custom_message=custom_msg,
                )
                return cand_item, to_addr, None
            except Exception as exc:  # noqa: BLE001
                return cand_item, to_addr, exc

        if len(to_send) > 3:
            with ThreadPoolExecutor(max_workers=4) as pool:
                send_results = list(pool.map(_send_one, to_send))
        else:
            send_results = [_send_one(item) for item in to_send]

        succeeded: list[tuple[str, str]] = []
        for cand_item, to_addr, err in send_results:
            if err is None:
                succeeded.append((cand_item.id, cand_item.status))
                if cand_item.status == "shortlisted":
                    emailed_shortlist_count += 1
                else:
                    emailed_reject_count += 1
            else:
                logger.warning("Không gửi được email thông báo hàng loạt tới %s: %s", to_addr, err)
                email_failures.append(
                    BatchEmailFailure(
                        candidate_id=cand_item.id,
                        candidate_name=cand_item.parsed.full_name or cand_item.filename,
                        email=to_addr,
                        status=cand_item.status,
                        detail="Không gửi được email thông báo tới hộp thư này.",
                    )
                )

        if succeeded:
            notified_at = storage.mark_candidates_notified(job.id, succeeded)
            succeeded_map = dict(succeeded)
            candidates = [
                c.model_copy(
                    update={
                        "last_notified_status": succeeded_map[c.id],
                        "last_notified_at": notified_at,
                    }
                )
                if c.id in succeeded_map
                else c
                for c in candidates
            ]

    if (
        shortlisted_count > 0
        or rejected_count > 0
        or emailed_shortlist_count > 0
        or emailed_reject_count > 0
        or email_failures
    ):
        parts = []
        if shortlisted_count > 0 and sf is not None:
            parts.append(f"+{shortlisted_count} Shortlist (>={sf:g}đ)")
        if rejected_count > 0 and rb is not None:
            parts.append(f"+{rejected_count} Từ chối (<{rb:g}đ)")
        if emailed_shortlist_count > 0:
            parts.append(f"gửi {emailed_shortlist_count} mail Shortlist")
        if emailed_reject_count > 0:
            parts.append(f"gửi {emailed_reject_count} mail Từ chối")
        if email_failures:
            parts.append(f"{len(email_failures)} mail lỗi")
        audit.record(
            "candidate.auto_triage",
            actor=user,
            target_id=job.id,
            target_label=job.title,
            detail="Sàng lọc nhanh: " + ", ".join(parts),
        )

    return AutoTriageResponse(
        shortlisted_count=shortlisted_count,
        rejected_count=rejected_count,
        emailed_shortlist_count=emailed_shortlist_count,
        emailed_reject_count=emailed_reject_count,
        skipped_no_email_count=skipped_no_email_count,
        skipped_warning_count=skipped_warning_count,
        skipped_already_notified_count=skipped_already_notified_count,
        email_failures=email_failures,
        candidates=candidates,
    )


@router.patch("/api/candidates/{candidate_id}", response_model=CandidateOut)
def update_candidate_pipeline(
    candidate_id: str,
    payload: UpdateCandidateRequest,
    user: user_store.User = Depends(get_current_user),
):
    cand = storage.get_candidate(candidate_id)
    job = storage.get_job(cand.job_id) if cand else None
    if cand is None or job is None:
        raise HTTPException(404, "Không tìm thấy ứng viên.")
    # Chỉ chủ vị trí hoặc quản trị viên mới được đổi trạng thái / ghi chú HR.
    ensure_can_modify_job(user, job)

    if payload.status is not None and payload.status not in CANDIDATE_STATUSES:
        raise HTTPException(400, f"Trạng thái không hợp lệ. Chọn một trong: {', '.join(CANDIDATE_STATUSES)}.")

    recipient_email = ""
    if payload.notify_email:
        if not mailer.is_configured():
            raise HTTPException(503, "Hệ thống chưa cấu hình máy chủ gửi email (SMTP).")
        raw_email = mailer.normalize_recipient_email(cand.contact_email, cand.parsed.email)
        if not raw_email and cand.owner_id:
            owner = user_store.get_by_id(cand.owner_id)
            if owner:
                raw_email = mailer.normalize_recipient_email(owner.email)
        if not raw_email:
            raise HTTPException(400, "Hồ sơ này không có địa chỉ email hợp lệ để gửi thông báo.")
        recipient_email = raw_email

    note = payload.recruiter_note.strip() if payload.recruiter_note is not None else None
    updated = storage.update_candidate(candidate_id, status=payload.status, recruiter_note=note)
    if updated is None:
        raise HTTPException(404, "Không tìm thấy ứng viên.")

    if payload.notify_email and recipient_email:
        try:
            mailer.send_candidate_status_email(
                to_email=recipient_email,
                candidate_name=updated.parsed.full_name or updated.filename,
                job_title=job.title,
                status=updated.status,
                custom_message=payload.email_message or "",
            )
        except Exception as exc:  # noqa: BLE001
            logger.exception("Không gửi được email thông báo tới ứng viên %s", recipient_email)
            raise HTTPException(503, "Đã lưu trạng thái nhưng chưa gửi được email thông báo.") from exc
        notified_at = storage.mark_candidates_notified(job.id, [(updated.id, updated.status)])
        updated = updated.model_copy(
            update={"last_notified_status": updated.status, "last_notified_at": notified_at}
        )

    status_changed = payload.status is not None and payload.status != cand.status
    email_sent = bool(payload.notify_email and recipient_email)
    if status_changed or email_sent:
        detail = f"{job.title}: {cand.status} -> {updated.status}"
        if email_sent:
            detail += f" (đã gửi email tới {recipient_email})"
        audit.record(
            "candidate.status_change",
            actor=user,
            target_id=updated.id,
            target_label=updated.parsed.full_name or updated.filename,
            detail=detail,
        )

    return updated


@router.post("/api/candidates/{candidate_id}/interview-guide", response_model=CandidateOut)
def create_candidate_interview_guide(
    candidate_id: str,
    user: user_store.User = Depends(get_current_user),
):
    cand = storage.get_candidate(candidate_id)
    job = storage.get_job(cand.job_id) if cand else None
    if cand is None or job is None:
        raise HTTPException(404, "Không tìm thấy ứng viên.")
    ensure_can_modify_job(user, job)

    try:
        guide = interview.generate_interview_guide(cand.parsed, job.parsed, cand.match)
    except Exception as exc:
        logger.exception("Interview guide generation failed for candidate %s", candidate_id)
        raise HTTPException(502, f"Lỗi khi sinh bộ câu hỏi phỏng vấn: {exc}") from exc

    updated = storage.save_candidate_interview_guide(candidate_id, guide)
    if updated is None:
        raise HTTPException(404, "Không tìm thấy ứng viên.")

    verb = "Tạo lại" if cand.interview_guide is not None else "Tạo mới"
    audit.record(
        "candidate.interview_guide",
        actor=user,
        target_id=updated.id,
        target_label=updated.parsed.full_name or updated.filename,
        detail=f"{job.title}: {verb} {len(guide.questions)} câu hỏi phỏng vấn",
    )
    return updated


@router.get("/api/candidates/{candidate_id}/file", response_model=CandidateFileUrlOut)
def get_candidate_original_file(
    candidate_id: str,
    expires_in: int = Query(default=300, ge=30, le=3600),
    user: user_store.User = Depends(get_current_user),
):
    """Cấp presigned URL tạm thời để tải/xem lại tệp CV gốc trên S3/MinIO."""
    cand = storage.get_candidate(candidate_id)
    job = storage.get_job(cand.job_id) if cand else None
    if cand is None or job is None:
        raise HTTPException(404, "Không tìm thấy ứng viên.")
    ensure_can_modify_candidate(user, job, cand)
    if not object_storage.is_enabled():
        raise HTTPException(503, "Chưa cấu hình kho lưu trữ tệp CV gốc (S3/MinIO).")
    if not cand.storage_key:
        raise HTTPException(404, "Hồ sơ này chưa có tệp CV gốc trên kho lưu trữ.")
    url = object_storage.presigned_get_url(cand.storage_key, expires_seconds=expires_in)
    if not url:
        raise HTTPException(502, "Không tạo được đường dẫn tải tệp CV gốc.")
    return CandidateFileUrlOut(url=url, filename=cand.filename, expires_in=expires_in)


@router.get("/api/jobs/{job_id}/talent-pool", response_model=list[TalentPoolMatch])
def get_job_talent_pool(
    job_id: str,
    limit: int = Query(default=10, ge=1, le=50),
    min_score: float = Query(default=0.0, ge=0.0, le=100.0),
    user: user_store.User = Depends(require_writer),
):
    """Gợi ý ứng viên tiềm năng từ các vị trí tuyển dụng khác dựa trên vector embedding & kỹ năng."""
    job = storage.get_job(job_id)
    if job is None:
        raise HTTPException(404, "Không tìm thấy job.")
    ensure_can_modify_job(user, job)
    owner_scope = None if user.role == "admin" else user.id
    grouped = storage.list_candidates_by_managed_jobs(owner_id=owner_scope)
    all_candidates = [c for group in grouped.values() for c in group]
    vectors = storage.list_candidate_embeddings(owner_id=owner_scope)
    return talent_pool.rank_talent_pool(
        job.parsed,
        all_candidates,
        exclude_job_id=job_id,
        candidate_vectors=vectors,
        top_k=limit,
        min_score=min_score,
    )


@router.delete("/api/candidates/{candidate_id}")
def remove_candidate(candidate_id: str, user: user_store.User = Depends(get_current_user)):
    cand = storage.get_candidate(candidate_id)
    job = storage.get_job(cand.job_id) if cand else None
    if cand is None or job is None:
        raise HTTPException(404, "Không tìm thấy ứng viên.")
    ensure_can_modify_candidate(user, job, cand)
    if cand.storage_key and object_storage.is_enabled():
        object_storage.delete_object(cand.storage_key)
    storage.delete_candidate(candidate_id)
    return {"ok": True}
