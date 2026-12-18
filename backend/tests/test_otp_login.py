"""Kiểm thử xác thực 2 bước (2FA): Email + Mật khẩu -> Mã OTP qua email -> Phiên đăng nhập."""
from __future__ import annotations

import re

from app.auth import otp_store, security
from app.core import mailer
from app.core.permissions import get_current_user
from app.job import storage
from app.main import app


def _fresh(monkeypatch):
    app.dependency_overrides.pop(get_current_user, None)
    security.login_throttle._failures.clear()
    security.register_throttle._failures.clear()
    security.email_throttle._failures.clear()
    monkeypatch.delenv("ADMIN_EMAIL", raising=False)
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("ALLOW_REGISTRATION", "true")


def _extract_otp(body: str) -> str:
    m = re.search(r"\b(\d{6})\b", body)
    assert m, f"Không tìm thấy mã OTP 6 số trong email:\n{body}"
    return m.group(1)


def test_2fa_login_requires_password_then_otp_and_one_time_use(client, monkeypatch):
    _fresh(monkeypatch)
    sent: list[tuple[str, str, str]] = []
    monkeypatch.setattr(mailer, "send_email", lambda to, subj, body: sent.append((to, subj, body)))

    client.post("/api/auth/setup", json={"email": "admin@test.com", "name": "Admin", "password": "Password123"})
    client.post("/api/auth/logout")

    # Mật khẩu sai -> 401 và không gửi email OTP nào
    bad = client.post("/api/auth/login", json={"email": "admin@test.com", "password": "WrongPassword"})
    assert bad.status_code == 401
    assert sent == []

    # Bước 1: Mật khẩu đúng -> trả otp_required=True + otp_token, CHƯA cấp cookie phiên hay access_token
    step1 = client.post("/api/auth/login", json={"email": "admin@test.com", "password": "Password123"})
    assert step1.status_code == 200
    body1 = step1.json()
    assert body1["otp_required"] is True
    assert body1["access_token"] is None
    assert body1["user"] is None
    otp_token = body1["otp_token"]
    assert otp_token
    assert client.cookies.get(security.SESSION_COOKIE) is None
    assert client.get("/api/auth/me").status_code == 401

    # otp_token không thể bị lạm dụng làm Bearer access token
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {otp_token}"}).status_code == 401

    assert len(sent) == 1
    code = _extract_otp(sent[0][2])

    # DB chỉ lưu bản băm HMAC-SHA256, không lưu mã OTP thô
    with storage.get_conn() as conn:
        row = conn.execute("SELECT code_hash FROM email_otps WHERE email = %s", ("admin@test.com",)).fetchone()
    assert row is not None and row["code_hash"] != code

    # Không có otp_token hợp lệ thì biết mã OTP cũng không đăng nhập được
    assert client.post("/api/auth/otp/verify", json={"otp_token": "forged", "code": code}).status_code == 401

    # Bước 2: Gửi đúng otp_token + code -> cấp phiên đăng nhập
    step2 = client.post("/api/auth/otp/verify", json={"otp_token": otp_token, "code": code})
    assert step2.status_code == 200, step2.text
    assert step2.json()["user"]["email"] == "admin@test.com"
    assert client.cookies.get(security.SESSION_COOKIE) is not None
    assert client.get("/api/auth/me").status_code == 200

    # Dùng lại cùng mã OTP lần 2 bị từ chối
    assert client.post("/api/auth/otp/verify", json={"otp_token": otp_token, "code": code}).status_code == 401


def test_2fa_resend_and_invalidation_after_max_wrong_attempts(client, monkeypatch):
    _fresh(monkeypatch)
    monkeypatch.setattr(security.login_throttle, "max_failures", 20)
    sent: list[tuple[str, str, str]] = []
    monkeypatch.setattr(mailer, "send_email", lambda to, subj, body: sent.append((to, subj, body)))

    client.post("/api/auth/setup", json={"email": "admin@test.com", "name": "Admin", "password": "Password123"})
    client.post("/api/auth/logout")

    otp_token = client.post(
        "/api/auth/login", json={"email": "admin@test.com", "password": "Password123"}
    ).json()["otp_token"]
    first_code = _extract_otp(sent[-1][2])

    # Gửi lại mã OTP mới -> mã cũ bị thay thế, mã mới có hiệu lực
    res_resend = client.post("/api/auth/otp/resend", json={"otp_token": otp_token})
    assert res_resend.status_code == 200
    second_code = _extract_otp(sent[-1][2])
    if second_code != first_code:
        assert client.post("/api/auth/otp/verify", json={"otp_token": otp_token, "code": first_code}).status_code == 401

    # Yêu cầu mã mới rồi cố tình nhập sai đủ MAX_OTP_ATTEMPTS lần -> mã bị hủy hoàn toàn
    client.post("/api/auth/otp/resend", json={"otp_token": otp_token})
    third_code = _extract_otp(sent[-1][2])
    wrong = "000000" if third_code != "000000" else "999999"

    for _ in range(otp_store.MAX_OTP_ATTEMPTS):
        assert client.post("/api/auth/otp/verify", json={"otp_token": otp_token, "code": wrong}).status_code == 401

    # Nhập đúng mã thật sau khi đã vượt ngưỡng đoán sai vẫn bị từ chối
    assert client.post("/api/auth/otp/verify", json={"otp_token": otp_token, "code": third_code}).status_code == 401
