"""Kiểm thử xác thực (/api/auth/*) và quản trị người dùng (/api/users/*)."""
from __future__ import annotations

from app.auth import security
from app.core.permissions import get_current_user
from app.main import app


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_setup_login_register_and_change_password(client, monkeypatch):
    app.dependency_overrides.pop(get_current_user, None)
    security.login_throttle._failures.clear()
    security.register_throttle._failures.clear()
    monkeypatch.delenv("ADMIN_EMAIL", raising=False)
    monkeypatch.setenv("ALLOW_REGISTRATION", "true")

    cfg = client.get("/api/auth/config").json()
    assert cfg["setup_required"] is True

    # Setup admin đầu tiên
    setup_res = client.post(
        "/api/auth/setup",
        json={"email": "admin@test.com", "name": "Root Admin", "password": "Password123"},
    )
    assert setup_res.status_code == 200, setup_res.text
    admin_token = setup_res.json()["access_token"]
    assert setup_res.json()["user"]["role"] == "admin"

    assert client.get("/api/auth/config").json()["setup_required"] is False
    # Không cho setup lần 2
    assert (
        client.post(
            "/api/auth/setup",
            json={"email": "other@test.com", "name": "Other", "password": "Password123"},
        ).status_code
        == 409
    )

    # Tự đăng ký tạo viewer
    reg = client.post(
        "/api/auth/register",
        json={"email": "viewer@test.com", "name": "Viewer", "password": "Password123"},
    )
    assert reg.status_code == 200, reg.text
    viewer_token = reg.json()["access_token"]
    assert reg.json()["user"]["role"] == "viewer"

    # Đổi mật khẩu và đăng nhập lại bằng mật khẩu mới
    assert (
        client.post(
            "/api/auth/change-password",
            headers=_auth(viewer_token),
            json={"current_password": "wrong", "new_password": "NewPassword123"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/auth/change-password",
            headers=_auth(viewer_token),
            json={"current_password": "Password123", "new_password": "NewPassword123"},
        ).status_code
        == 200
    )
    assert (
        client.post("/api/auth/login", json={"email": "viewer@test.com", "password": "Password123"}).status_code
        == 401
    )
    login_ok = client.post("/api/auth/login", json={"email": "viewer@test.com", "password": "NewPassword123"})
    assert login_ok.status_code == 200

    # Admin không thể tự khóa chính mình khi là admin cuối cùng
    admin_id = setup_res.json()["user"]["id"]
    assert (
        client.patch(f"/api/users/{admin_id}", headers=_auth(admin_token), json={"is_active": False}).status_code
        == 409
    )


def test_request_recruiter_and_admin_management(client, monkeypatch):
    app.dependency_overrides.pop(get_current_user, None)
    security.login_throttle._failures.clear()
    security.register_throttle._failures.clear()
    monkeypatch.delenv("ADMIN_EMAIL", raising=False)
    monkeypatch.setenv("ALLOW_REGISTRATION", "true")

    admin_token = client.post(
        "/api/auth/setup",
        json={"email": "admin@test.com", "name": "Admin", "password": "Password123"},
    ).json()["access_token"]

    reg = client.post(
        "/api/auth/register",
        json={"email": "user@test.com", "name": "User", "password": "Password123"},
    ).json()
    user_id = reg["user"]["id"]
    user_token = reg["access_token"]

    # Viewer không vào được /api/users
    assert client.get("/api/users", headers=_auth(user_token)).status_code == 403

    # Viewer xin quyền nhà tuyển dụng
    req = client.post("/api/auth/request-recruiter", headers=_auth(user_token))
    assert req.status_code == 200
    assert req.json()["recruiter_requested_at"] is True
    assert client.post("/api/auth/request-recruiter", headers=_auth(user_token)).status_code == 409

    # Admin duyệt lên recruiter và xóa cờ chờ duyệt
    approved = client.patch(
        f"/api/users/{user_id}",
        headers=_auth(admin_token),
        json={"role": "recruiter", "recruiter_requested_at": False},
    )
    assert approved.status_code == 200
    assert approved.json()["role"] == "recruiter"
    assert approved.json()["recruiter_requested_at"] is False

    # Admin tạo user mới và khóa tài khoản -> user bị khóa không gọi được /auth/me
    created = client.post(
        "/api/users",
        headers=_auth(admin_token),
        json={"email": "new@test.com", "name": "New", "role": "viewer", "password": "Password123"},
    )
    assert created.status_code == 200
    new_token = client.post(
        "/api/auth/login", json={"email": "new@test.com", "password": "Password123"}
    ).json()["access_token"]

    assert client.patch(
        f"/api/users/{created.json()['id']}",
        headers=_auth(admin_token),
        json={"is_active": False},
    ).status_code == 200
    assert client.get("/api/auth/me", headers=_auth(new_token)).status_code == 401
