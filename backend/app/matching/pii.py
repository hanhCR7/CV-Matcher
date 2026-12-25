"""Ẩn danh dữ liệu cá nhân (PII masking) trước khi gửi văn bản CV ra ngoài (OpenAI API).

Hỗ trợ tuân thủ Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 và Nghị định 356/2025/NĐ-CP.
Mặc định tắt (`PII_MASKING_ENABLED=false`) để giữ nguyên khả năng trích xuất email/SĐT khi
chạy nội bộ; bật `PII_MASKING_ENABLED=true` khi triển khai yêu cầu che PII trước khi gọi LLM.
"""
from __future__ import annotations

import os
import re

_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_ID_NUMBER_RE = re.compile(
    r"(?i)\b(cccd|cmnd|căn\s*cước(?:\s*công\s*dân)?|chứng\s*minh\s*nhân\s*dân|số\s*định\s*danh|id\s*number)\s*[:\-]?\s*(\d{9}|\d{12})\b"
)
_PHONE_RE = re.compile(
    r"(?<!\d)(?:\+84|84|0)(?:[\s.\-]?\d){8,10}(?!\d)"
)
_NAME_LINE_RE = re.compile(
    r"(?im)^(\s*(?:họ\s*(?:và\s*)?tên|full\s*name|candidate\s*name)\s*[:\-]\s*)(.+?)\s*$"
)


def is_masking_enabled() -> bool:
    return os.environ.get("PII_MASKING_ENABLED", "false").strip().lower() in {"1", "true", "yes", "on"}


def is_consent_required() -> bool:
    return os.environ.get("REQUIRE_UPLOAD_CONSENT", "false").strip().lower() in {"1", "true", "yes", "on"}


def mask_pii(text: str | None) -> str:
    """Che email, số điện thoại, số CCCD/CMND và dòng họ tên có nhãn trong văn bản CV."""
    if not text:
        return ""
    masked = _EMAIL_RE.sub("[EMAIL]", text)
    masked = _ID_NUMBER_RE.sub(lambda m: f"{m.group(1)}: [ID_NUMBER]", masked)
    masked = _PHONE_RE.sub("[PHONE]", masked)
    masked = _NAME_LINE_RE.sub(lambda m: f"{m.group(1)}[FULL_NAME]", masked)
    return masked


def mask_if_enabled(text: str | None) -> str:
    """Chỉ che PII khi `PII_MASKING_ENABLED=true`."""
    if not text:
        return ""
    return mask_pii(text) if is_masking_enabled() else text
