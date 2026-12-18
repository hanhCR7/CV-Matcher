"""Kiểm thử Nhật ký hoạt động (Audit log), Xác minh email, Quên mật khẩu và Tự gắn Google."""
from __future__ import annotations

from urllib.parse import parse_qs, urlparse

from app.api import auth_routes
from app.auth import security
from app.core import mailer
from app.core.permissions import get_current_user
from app.main import app


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _fresh(monkeypatch):
    app.dependency_overrides.pop(get_current_user, None)
    security.login_throttle._failures.clear()
    security.register_throttle._failures.clear()
    security.email_throttle._failures.clear()
    monkeypatch.delenv("ADMIN_EMAIL", raising=False)
    monkeypatch.delenv("SMTP_HOST", raising=False)
    monkeypatch.delenv("REQUIRE_EMAIL_VERIFICATION", raising=False)
    monkeypatch.setenv("ALLOW_REGISTRATION", "true")


def _extract_param_from_email(body: str, param: str) -> str:
    for line in body.splitlines():
        line = line.strip()
        if line.startswith("http://") or line.startswith("https://"):
            qs = parse_qs(urlparse(line).query)
            if param in qs:
                return qs[param][0]
    raise AssertionError(f"Không tìm thấy link có {param} trong email:\n{body}")


def test_audit_log_records_admin_and_permission_events(client, monkeypatch):
    _fresh(monkeypatch)

    admin_res = client.post(
        "/api/auth/setup",
        json={"email": "admin@test.com", "name": "Admin", "password": "Password123"},
    ).json()
    admin_hdr = _auth(admin_res["access_token"])

    user_res = client.post(
        "/api/auth/register",
        json={"email": "u@test.com", "name": "User", "password": "Password123"},
    ).json()
    user_id = user_res["user"]["id"]
    user_hdr = _auth(user_res["access_token"])

    # Người thường không xem được audit log
    assert client.get("/api/audit-logs", headers=user_hdr).status_code == 403

    # Xin quyền -> duyệt -> hạ quyền -> khóa -> mở khóa -> đặt lại mật khẩu
    assert client.post("/api/auth/request-recruiter", headers=user_hdr).status_code == 200
    assert (
        client.patch(
            f"/api/users/{user_id}",
            headers=admin_hdr,
            json={"role": "recruiter", "recruiter_requested_at": False},
        ).status_code
        == 200
    )
    assert client.patch(f"/api/users/{user_id}", headers=admin_hdr, json={"role": "viewer"}).status_code == 200
    assert client.patch(f"/api/users/{user_id}", headers=admin_hdr, json={"is_active": False}).status_code == 200
    assert client.patch(f"/api/users/{user_id}", headers=admin_hdr, json={"is_active": True}).status_code == 200
    assert (
        client.patch(f"/api/users/{user_id}", headers=admin_hdr, json={"password": "NewPassword123"}).status_code
        == 200
    )

    logs = client.get("/api/audit-logs", headers=admin_hdr).json()
    actions = [entry["action"] for entry in logs]
    for expected in (
        "admin.setup",
        "user.request_recruiter",
        "user.approve_recruiter",
        "user.role_change",
        "user.lock",
        "user.unlock",
        "user.password_reset",
    ):
        assert expected in actions, f"Thiếu {expected} trong {actions}"

    # Lọc theo action
    locked_only = client.get("/api/audit-logs?action=user.lock", headers=admin_hdr).json()
    assert len(locked_only) == 1
    assert locked_only[0]["target_label"] == "u@test.com"
    assert locked_only[0]["actor_email"] == "admin@test.com"


def test_email_verification_and_password_reset_flow(client, monkeypatch):
    _fresh(monkeypatch)
    sent: list[tuple[str, str, str]] = []
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setattr(mailer, "send_email", lambda to, subj, body: sent.append((to, subj, body)))

    client.post("/api/auth/setup", json={"email": "admin@test.com", "name": "Admin", "password": "Password123"})

    cfg = client.get("/api/auth/config").json()
    assert cfg["email_enabled"] is True
    assert cfg["email_verification_required"] is True

    # Đăng ký khi bật SMTP: chưa cấp token ngay, gửi email xác minh
    reg = client.post(
        "/api/auth/register",
        json={"email": "alice@test.com", "name": "Alice", "password": "Password123"},
    )
    assert reg.status_code == 200
    assert reg.json()["verification_required"] is True
    assert reg.json()["access_token"] is None
    assert reg.json()["user"]["email_verified"] is False
    assert len(sent) == 1

    # Chưa xác minh thì chưa đăng nhập được
    assert (
        client.post("/api/auth/login", json={"email": "alice@test.com", "password": "Password123"}).status_code
        == 403
    )

    # Token xác minh không thể bị lạm dụng làm Bearer access token
    verify_token = _extract_param_from_email(sent[-1][2], "verify")
    assert client.get("/api/auth/me", headers=_auth(verify_token)).status_code == 401

    # Gửi lại email xác minh
    assert client.post("/api/auth/resend-verification", json={"email": "alice@test.com"}).status_code == 200
    assert len(sent) == 2
    verify_token = _extract_param_from_email(sent[-1][2], "verify")

    # Xác minh thành công -> đăng nhập luôn
    ver_res = client.post("/api/auth/verify-email", json={"token": verify_token})
    assert ver_res.status_code == 200, ver_res.text
    alice_token = ver_res.json()["access_token"]
    assert ver_res.json()["user"]["email_verified"] is True

    # Quên mật khẩu & đặt lại mật khẩu một lần duy nhất
    assert client.post("/api/auth/forgot-password", json={"email": "alice@test.com"}).status_code == 200
    assert len(sent) == 3
    reset_token = _extract_param_from_email(sent[-1][2], "reset")

    # Token reset cũng không thể dùng làm Bearer access token
    assert client.get("/api/auth/me", headers=_auth(reset_token)).status_code == 401

    reset_res = client.post(
        "/api/auth/reset-password",
        json={"token": reset_token, "new_password": "ResetPassword456"},
    )
    assert reset_res.status_code == 200

    # Phiên cũ trước khi reset mật khẩu bị thu hồi ngay
    assert client.get("/api/auth/me", headers=_auth(alice_token)).status_code == 401
    # Dùng lại cùng link reset lần 2 bị từ chối
    assert (
        client.post(
            "/api/auth/reset-password",
            json={"token": reset_token, "new_password": "AnotherPassword789"},
        ).status_code
        == 400
    )
    # Đăng nhập bằng mật khẩu mới thành công
    assert (
        client.post("/api/auth/login", json={"email": "alice@test.com", "password": "ResetPassword456"}).status_code
        == 200
    )


def test_google_auto_links_only_when_existing_account_is_email_verified(client, monkeypatch):
    _fresh(monkeypatch)
    admin_res = client.post(
        "/api/auth/setup", json={"email": "admin@test.com", "name": "Admin", "password": "Password123"}
    ).json()
    admin_hdr = _auth(admin_res["access_token"])

    # Tài khoản tự đăng ký chưa xác minh email
    reg = client.post(
        "/api/auth/register", json={"email": "bob@test.com", "name": "Bob", "password": "Password123"}
    ).json()
    bob_id = reg["user"]["id"]
    assert reg["user"]["email_verified"] is False

    monkeypatch.setattr(
        auth_routes,
        "_verify_google",
        lambda cred: {"sub": "google-sub-bob", "email": "bob@test.com", "email_verified": True, "name": "Bob"},
    )

    # Chưa xác minh email => KHÔNG tự gắn (tránh chiếm tài khoản đăng ký trước)
    assert client.post("/api/auth/google", json={"credential": "fake"}).status_code == 409

    # Sau khi tài khoản đã xác minh email => Google tự gắn an toàn và đăng nhập thành công
    client.patch(f"/api/users/{bob_id}", headers=admin_hdr, json={"email_verified": True})
    g_res = client.post("/api/auth/google", json={"credential": "fake"})
    assert g_res.status_code == 200, g_res.text
    assert g_res.json()["user"]["id"] == bob_id


def test_resend_smtp_config_auto_switches_to_https_api(monkeypatch):
    captured: list[tuple[str, dict]] = []
    monkeypatch.setenv("SMTP_HOST", "smtp.resend.com")
    monkeypatch.setenv("SMTP_PORT", "587")
    monkeypatch.setenv("SMTP_USER", "resend")
    monkeypatch.setenv("SMTP_PASSWORD", "re_test_api_key_123")
    monkeypatch.setenv("SMTP_FROM", "CV Matcher <noreply@cvmatcher.click>")
    monkeypatch.setattr(mailer, "_post_resend", lambda key, payload: captured.append((key, payload)))

    assert mailer.is_configured() is True
    mailer.send_login_otp_email("user@example.com", "Hanh", "123456")

    assert len(captured) == 1
    key, payload = captured[0]
    assert key == "re_test_api_key_123"
    assert payload["from"] == "CV Matcher <noreply@cvmatcher.click>"
    assert payload["to"] == ["user@example.com"]
    assert "123456" in payload["subject"]
    assert "123456" in payload["text"]
