"""Xuất bảng xếp hạng ứng viên ra định dạng CSV chuẩn UTF-8 có BOM cho Excel tiếng Việt."""
from __future__ import annotations

import csv
import io
import re
import unicodedata
from datetime import datetime, timezone

from ..core.models import CandidateOut, JobOut

STATUS_LABELS: dict[str, str] = {
    "new": "Mới nộp",
    "shortlisted": "Shortlist",
    "interview": "Mời phỏng vấn",
    "hired": "Trúng tuyển",
    "rejected": "Từ chối",
}

def _csv_headers(embedding_weight: int = 40) -> list[str]:
    emb_w = max(0, min(100, int(embedding_weight)))
    llm_w = 100 - emb_w
    return [
        "Hạng",
        "Họ và tên",
        "Email",
        "Số điện thoại",
        "Địa điểm",
        "Số năm kinh nghiệm",
        "Điểm tổng (/100)",
        f"Điểm ngữ nghĩa ({emb_w}%)",
        f"Điểm đánh giá AI ({llm_w}%)",
        "Đề xuất AI",
        "Trạng thái tuyển dụng",
        "Kỹ năng bắt buộc đã khớp",
        "Kỹ năng bắt buộc còn thiếu",
        "Đánh giá kinh nghiệm",
        "Điểm mạnh",
        "Điểm cần lưu ý",
        "Nhận xét AI",
        "Ghi chú nội bộ HR",
        "Tên file CV",
        "Ngày nộp",
    ]


CSV_HEADERS: list[str] = _csv_headers(40)

_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def _safe_text(value: str | None) -> str:
    """Làm sạch ký tự xuống dòng thừa và chống CSV Formula Injection khi mở trên Excel."""
    if not value:
        return ""
    cleaned = value.replace("\r\n", "\n").replace("\r", "\n").strip()
    if cleaned.startswith(_FORMULA_PREFIXES):
        return f"'{cleaned}"
    return cleaned


def slugify_filename(title: str) -> str:
    """Chuyển tên vị trí tiếng Việt có dấu thành slug ASCII an toàn cho tên file trên mọi hệ điều hành."""
    normalized = unicodedata.normalize("NFD", title.replace("đ", "d").replace("Đ", "D"))
    ascii_text = "".join(ch for ch in normalized if unicodedata.category(ch) != "Mn")
    slug = re.sub(r"[^a-zA-Z0-9]+", "-", ascii_text.lower()).strip("-")
    return slug[:48] or "vi-tri"


def build_candidates_csv(
    job: JobOut,
    all_candidates: list[CandidateOut],
    *,
    status_filter: str | None = None,
) -> tuple[str, str]:
    """Trả về `(filename, csv_string_with_utf8_bom)`.

    `all_candidates` sẽ được sắp theo `final_score` giảm dần để tính thứ hạng gốc (#1, #2...),
    sau đó mới áp dụng `status_filter` (nếu có) để thứ hạng vẫn chính xác.
    """
    ranked = sorted(all_candidates, key=lambda c: c.match.final_score, reverse=True)
    rank_map = {c.id: idx + 1 for idx, c in enumerate(ranked)}

    rows_to_export = (
        [c for c in ranked if (c.status or "new") == status_filter]
        if status_filter
        else ranked
    )

    buf = io.StringIO()
    # Ghi UTF-8 BOM để Microsoft Excel nhận diện đúng bảng mã tiếng Việt có dấu
    buf.write("\ufeff")
    writer = csv.writer(buf, lineterminator="\r\n")
    writer.writerow(_csv_headers(job.embedding_weight))

    for cand in rows_to_export:
        p = cand.parsed
        m = cand.match
        status_key = cand.status or "new"
        created_str = cand.created_at.strftime("%d/%m/%Y") if cand.created_at else ""
        # Nếu SĐT bắt đầu bằng 0 (ví dụ 0901234567), thêm nháy đơn để Excel không cắt mất số 0 đầu
        phone = _safe_text(p.phone)
        if phone and phone[0] == "0" and phone.isdigit():
            phone = f"'{phone}"

        writer.writerow(
            [
                rank_map.get(cand.id, ""),
                _safe_text(p.full_name or cand.filename),
                _safe_text(p.email or cand.contact_email),
                phone,
                _safe_text(p.location),
                p.total_years_experience if p.total_years_experience is not None else "",
                round(m.final_score, 1),
                round(m.embedding_score, 1),
                round(m.llm_score, 1),
                _safe_text(m.recommendation),
                STATUS_LABELS.get(status_key, status_key),
                _safe_text("; ".join(m.matched_skills)),
                _safe_text("; ".join(m.missing_required_skills)),
                _safe_text(m.experience_fit),
                _safe_text("; ".join(m.strengths)),
                _safe_text("; ".join(m.concerns)),
                _safe_text(m.explanation),
                _safe_text(cand.recruiter_note),
                _safe_text(cand.filename),
                created_str,
            ]
        )

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    suffix = f"-{status_filter}" if status_filter else ""
    filename = f"xep-hang-{slugify_filename(job.title)}{suffix}-{today}.csv"
    return filename, buf.getvalue()
