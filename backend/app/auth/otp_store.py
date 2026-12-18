"""Lưu trữ và kiểm tra mã OTP đăng nhập một lần trên PostgreSQL (băm HMAC-SHA256, giới hạn số lần thử)."""
from __future__ import annotations

import hmac
import secrets
from datetime import datetime, timedelta, timezone

from . import security
from ..core import db

OTP_EXPIRY_MINUTES = 10
MAX_OTP_ATTEMPTS = 5


def _as_datetime(value: datetime | str) -> datetime:
    if isinstance(value, datetime):
        return value
    return datetime.fromisoformat(value)


def issue_otp(email: str) -> str:
    """Sinh mã OTP 6 chữ số mới cho email (ghi đè mã cũ bằng UPSERT) và trả về mã thô để gửi email."""
    normalized = email.strip().lower()
    code = f"{secrets.randbelow(1_000_000):06d}"
    code_hash = security.hash_otp(normalized, code)
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=OTP_EXPIRY_MINUTES)

    with db.get_conn() as conn:
        conn.execute("DELETE FROM email_otps WHERE expires_at < %s", (now,))
        conn.execute(
            """INSERT INTO email_otps (email, code_hash, expires_at, attempts, created_at)
               VALUES (%s, %s, %s, 0, %s)
               ON CONFLICT (email) DO UPDATE
               SET code_hash = EXCLUDED.code_hash,
                   expires_at = EXCLUDED.expires_at,
                   attempts = 0,
                   created_at = EXCLUDED.created_at""",
            (normalized, code_hash, expires_at, now),
        )
    return code


def verify_and_consume_otp(email: str, code: str) -> bool:
    """Kiểm tra mã OTP trong giao dịch có khóa mức dòng (`SELECT ... FOR UPDATE`).
    - Đúng và còn hạn => xóa ngay (chỉ dùng 1 lần) và trả True.
    - Sai => tăng số lần thử; chạm MAX_OTP_ATTEMPTS thì hủy mã luôn và trả False.
    """
    normalized = email.strip().lower()
    cleaned_code = (code or "").strip()
    now = datetime.now(timezone.utc)

    with db.get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM email_otps WHERE email = %s FOR UPDATE",
            (normalized,),
        ).fetchone()
        if row is None:
            return False

        expires_at = _as_datetime(row["expires_at"])
        if now > expires_at or row["attempts"] >= MAX_OTP_ATTEMPTS:
            conn.execute("DELETE FROM email_otps WHERE email = %s", (normalized,))
            return False

        expected_hash = row["code_hash"]
        given_hash = security.hash_otp(normalized, cleaned_code)
        if len(cleaned_code) == 6 and cleaned_code.isdigit() and hmac.compare_digest(given_hash, expected_hash):
            conn.execute("DELETE FROM email_otps WHERE email = %s", (normalized,))
            return True

        new_attempts = int(row["attempts"]) + 1
        if new_attempts >= MAX_OTP_ATTEMPTS:
            conn.execute("DELETE FROM email_otps WHERE email = %s", (normalized,))
        else:
            conn.execute(
                "UPDATE email_otps SET attempts = %s WHERE email = %s",
                (new_attempts, normalized),
            )
        return False
