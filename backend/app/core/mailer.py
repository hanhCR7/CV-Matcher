"""Gửi email xác minh tài khoản, đặt lại mật khẩu và mã OTP qua Resend HTTPS API hoặc SMTP."""
from __future__ import annotations

import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
from urllib.parse import quote

import httpx

logger = logging.getLogger("cv-jd-matcher")

RESEND_API_URL = "https://api.resend.com/emails"


def _resend_api_key() -> str:
    """Trả về API key Resend nếu cấu hình RESEND_API_KEY hoặc dùng smtp.resend.com với key re_*."""
    if os.environ.get("SMTP_TRANSPORT", "").strip().lower() == "smtp":
        return ""
    explicit_key = os.environ.get("RESEND_API_KEY", "").strip()
    if explicit_key:
        return explicit_key
    host = os.environ.get("SMTP_HOST", "").strip().lower()
    password = os.environ.get("SMTP_PASSWORD", "").strip()
    if host == "smtp.resend.com" and password.startswith("re_"):
        return password
    return ""


def is_configured() -> bool:
    return bool(os.environ.get("SMTP_HOST", "").strip() or os.environ.get("RESEND_API_KEY", "").strip())


def normalize_recipient_email(*candidates: str | None) -> str:
    """Trả về địa chỉ email người nhận hợp lệ đầu tiên trong danh sách, hoặc chuỗi rỗng."""
    for raw in candidates:
        val = (raw or "").strip()
        if not val or "@" not in val or any(ch.isspace() for ch in val):
            continue
        local, _, domain = val.partition("@")
        if local and domain:
            return val
    return ""


def app_base_url() -> str:
    return (os.environ.get("APP_BASE_URL") or "http://localhost:3000").strip().rstrip("/")


def _post_resend(api_key: str, payload: dict[str, object]) -> None:
    """Gửi email qua Resend REST API (HTTPS cổng 443 — không bị ISP/VPS chặn như cổng SMTP 587)."""
    resp = httpx.post(
        RESEND_API_URL,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        json=payload,
        timeout=15.0,
    )
    if resp.status_code >= 400:
        raise RuntimeError(f"Resend API trả mã lỗi {resp.status_code}: {resp.text}")


def send_email(to_email: str, subject: str, text_body: str) -> None:
    """Gửi email qua Resend HTTPS API (nếu có key Resend) hoặc SMTP chuẩn."""
    user = os.environ.get("SMTP_USER", "").strip()
    sender = (
        os.environ.get("SMTP_FROM", "").strip()
        or (user if "@" in user else "")
        or "onboarding@resend.dev"
    )

    resend_key = _resend_api_key()
    if resend_key:
        _post_resend(
            resend_key,
            {
                "from": sender,
                "to": [to_email],
                "subject": subject,
                "text": text_body,
            },
        )
        return

    host = os.environ.get("SMTP_HOST", "").strip()
    if not host:
        raise RuntimeError("Chưa cấu hình SMTP_HOST hoặc RESEND_API_KEY.")

    try:
        port = int(os.environ.get("SMTP_PORT", "587"))
    except ValueError:
        port = 587
    password = os.environ.get("SMTP_PASSWORD", "")
    smtp_sender = os.environ.get("SMTP_FROM", "").strip() or user or "noreply@localhost"
    use_ssl = os.environ.get("SMTP_SSL", "").strip().lower() in ("1", "true", "yes", "on") or port in (465, 2465)
    use_tls = os.environ.get("SMTP_TLS", "true").strip().lower() not in ("0", "false", "no", "off")

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = smtp_sender
    msg["To"] = to_email
    msg.set_content(text_body)

    context = ssl.create_default_context()
    if use_ssl:
        with smtplib.SMTP_SSL(host, port, timeout=15, context=context) as server:
            if user:
                server.login(user, password)
            server.send_message(msg)
    else:
        with smtplib.SMTP(host, port, timeout=15) as server:
            if use_tls:
                server.starttls(context=context)
            if user:
                server.login(user, password)
            server.send_message(msg)


def send_verification_email(to_email: str, name: str, token: str) -> None:
    link = f"{app_base_url()}/login?verify={quote(token)}"
    greeting = f"Xin chào {name}," if name else "Xin chào,"
    body = (
        f"{greeting}\n\n"
        "Cảm ơn bạn đã đăng ký tài khoản tại CV Matcher.\n"
        "Vui lòng nhấn vào liên kết dưới đây để xác minh địa chỉ email của bạn (có hiệu lực trong 24 giờ):\n\n"
        f"{link}\n\n"
        "Nếu bạn không đăng ký tài khoản này, vui lòng bỏ qua email.\n"
    )
    send_email(to_email, "[CV Matcher] Xác minh địa chỉ email", body)


def send_password_reset_email(to_email: str, name: str, token: str) -> None:
    link = f"{app_base_url()}/login?reset={quote(token)}"
    greeting = f"Xin chào {name}," if name else "Xin chào,"
    body = (
        f"{greeting}\n\n"
        "Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản CV Matcher của bạn.\n"
        "Nhấn vào liên kết dưới đây để tạo mật khẩu mới (có hiệu lực trong 30 phút và chỉ dùng được một lần):\n\n"
        f"{link}\n\n"
        "Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.\n"
    )
    send_email(to_email, "[CV Matcher] Đặt lại mật khẩu", body)


def send_login_otp_email(to_email: str, name: str, code: str) -> None:
    greeting = f"Xin chào {name}," if name else "Xin chào,"
    body = (
        f"{greeting}\n\n"
        "Mã OTP đăng nhập một lần vào CV Matcher của bạn là:\n\n"
        f"    {code}\n\n"
        "Mã có hiệu lực trong 10 phút và chỉ dùng được một lần. "
        "Tuyệt đối không chia sẻ mã này cho bất kỳ ai.\n\n"
        "Nếu bạn không yêu cầu đăng nhập, hãy bỏ qua email này.\n"
    )
    send_email(to_email, f"[CV Matcher] Mã đăng nhập OTP: {code}", body)


_STATUS_EMAIL_TEMPLATES: dict[str, tuple[str, str]] = {
    "shortlisted": (
        "Hồ sơ của bạn đã vào vòng Shortlist",
        "Hồ sơ ứng tuyển của bạn đã vượt qua vòng sàng lọc ban đầu và được đưa vào danh sách Shortlist.",
    ),
    "interview": (
        "Thư mời phỏng vấn",
        "Chúc mừng bạn! Nhà tuyển dụng trân trọng mời bạn tham gia buổi phỏng vấn cho vị trí này.",
    ),
    "hired": (
        "Thông báo trúng tuyển",
        "Chúc mừng bạn đã xuất sắc vượt qua các vòng đánh giá và trúng tuyển vào vị trí này!",
    ),
    "rejected": (
        "Thông báo kết quả ứng tuyển",
        "Cảm ơn bạn đã dành thời gian quan tâm và ứng tuyển. Rất tiếc ở thời điểm hiện tại hồ sơ của bạn chưa thật sự phù hợp với yêu cầu của vị trí.",
    ),
}


def send_candidate_status_email(
    *,
    to_email: str,
    candidate_name: str,
    job_title: str,
    status: str,
    custom_message: str = "",
) -> None:
    subj_prefix, intro = _STATUS_EMAIL_TEMPLATES.get(
        status,
        ("Cập nhật trạng thái hồ sơ ứng tuyển", f"Trạng thái hồ sơ của bạn đã được cập nhật thành: {status}."),
    )
    greeting = f"Xin chào {candidate_name}," if candidate_name else "Xin chào bạn,"
    extra = f"\nLời nhắn từ Nhà tuyển dụng:\n{custom_message.strip()}\n" if custom_message.strip() else ""
    body = (
        f"{greeting}\n\n"
        f"Vị trí ứng tuyển: {job_title}\n"
        f"{intro}\n"
        f"{extra}\n"
        "Trân trọng,\nĐội ngũ Tuyển dụng - CV Matcher\n"
    )
    send_email(to_email, f"[CV Matcher] {subj_prefix} - {job_title}", body)
