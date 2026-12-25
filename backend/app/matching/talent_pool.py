"""Gợi ý ứng viên tiềm năng chéo giữa nhiều vị trí (Talent Pool matching).

Sử dụng vector embedding từ `paraphrase-multilingual-MiniLM-L12-v2` (384 chiều)
đã lưu sẵn trong `candidates.embedding_json` (hoặc tính tại chỗ nếu thiếu).
Hỗ trợ định dạng literal cho phần mở rộng `pgvector` khi triển khai PostgreSQL có `vector`.
"""
from __future__ import annotations

from typing import Sequence

import numpy as np

from . import embeddings, matcher
from ..core.models import CandidateOut, ParsedCV, ParsedJob, TalentPoolMatch


def format_pgvector(vec: Sequence[float]) -> str:
    """Chuyển vector float thành chuỗi literal chuẩn của `pgvector` (`[0.123, -0.456, ...]`)."""
    return "[" + ",".join(f"{float(x):.6f}" for x in vec) + "]"


def compute_profile_vector(cv: ParsedCV) -> list[float] | None:
    """Tính vector embedding cho hồ sơ CV để lưu trữ & tìm kiếm Talent Pool."""
    text = matcher._profile_text(cv)
    if not text.strip():
        return None
    vecs = embeddings.embed([text])
    if vecs is None or len(vecs) == 0:
        return None
    return [round(float(x), 6) for x in vecs[0]]


def compute_job_vector(job: ParsedJob) -> list[float] | None:
    text = matcher._job_text(job)
    if not text.strip():
        return None
    vecs = embeddings.embed([text])
    if vecs is None or len(vecs) == 0:
        return None
    return [round(float(x), 6) for x in vecs[0]]


def rank_talent_pool(
    target_job: ParsedJob,
    candidates: Sequence[CandidateOut],
    *,
    exclude_job_id: str,
    candidate_vectors: dict[str, Sequence[float]] | None = None,
    top_k: int = 10,
    min_score: float = 0.0,
) -> list[TalentPoolMatch]:
    """Xếp hạng ứng viên từ các vị trí khác theo độ tương đồng ngữ nghĩa & kỹ năng với JD đích."""
    job_vec_list = compute_job_vector(target_job)
    job_vec = np.asarray(job_vec_list, dtype=np.float32) if job_vec_list is not None else None
    cv_vec_map = candidate_vectors or {}

    results: list[TalentPoolMatch] = []
    seen_emails: set[str] = set()
    existing_emails = {
        (c.parsed.email or "").strip().lower()
        for c in candidates
        if c.job_id == exclude_job_id and (c.parsed.email or "").strip()
    }

    for cand in candidates:
        if cand.job_id == exclude_job_id:
            continue
        email_norm = (cand.parsed.email or "").strip().lower()
        if email_norm and (email_norm in existing_emails or email_norm in seen_emails):
            continue

        skill_score, matched_skills, _ = embeddings.skill_overlap_score(
            cand.parsed.skills, target_job.required_skills
        )

        semantic_score: float | None = None
        if job_vec is not None:
            raw_cv_vec = cv_vec_map.get(cand.id)
            if raw_cv_vec is None:
                raw_cv_vec = compute_profile_vector(cand.parsed)
            if raw_cv_vec is not None and len(raw_cv_vec) == len(job_vec):
                sim = embeddings.cosine_similarity(job_vec, np.asarray(raw_cv_vec, dtype=np.float32))
                sim = max(-1.0, min(1.0, sim))
                semantic_score = round((sim + 1.0) / 2.0 * 100.0, 1)

        if semantic_score is not None:
            score = round(0.6 * skill_score + 0.4 * semantic_score, 1)
        else:
            score = skill_score

        if score < min_score:
            continue
        if email_norm:
            seen_emails.add(email_norm)

        results.append(
            TalentPoolMatch(
                candidate_id=cand.id,
                source_job_id=cand.job_id,
                full_name=cand.parsed.full_name or cand.filename,
                email=cand.parsed.email,
                skills=list(cand.parsed.skills),
                matched_skills=matched_skills,
                similarity_score=score,
                status=cand.status,
            )
        )

    results.sort(key=lambda r: r.similarity_score, reverse=True)
    return results[: max(1, int(top_k))]
