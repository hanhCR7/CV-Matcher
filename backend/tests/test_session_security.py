"""Bảo mật phiên đăng nhập: thu hồi token khi đổi mật khẩu, và CORS không mở cho mọi nguồn."""
from __future__ import annotations

from app.auth import security
from app.core.permissions import get_current_user
from app.main import app, cors_origins


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _fresh(monkeypatch):
    app.dependency_overrides.pop(get_current_user, None)
    security.login_throttle._failures.clear()
    security.register_throttle._failures.clear()
    monkeypatch.delenv("ADMIN_EMAIL", raising=False)
    monkeypatch.setenv("ALLOW_REGISTRATION", "true")


def test_change_password_revokes_old_tokens_but_keeps_current_session(client, monkeypatch):
    _fresh(monkeypatch)
    client.post("/api/auth/setup", json={"email": "a@test.com", "name": "A", "password": "Password123"})
    old = client.post("/api/auth/register", json={"email": "u@test.com", "name": "U", "password": "Password123"})
    old_token = old.json()["access_token"]
    assert client.get("/api/auth/me", headers=_auth(old_token)).status_code == 200

    res = client.post(
        "/api/auth/change-password",
        headers=_auth(old_token),
        json={"current_password": "Password123", "new_password": "NewPassword123"},
    )
    assert res.status_code == 200
    new_token = res.json()["access_token"]

    # Token cũ (có thể đã bị lộ) hết hiệu lực ngay; token mới trong phản hồi dùng được.
    assert client.get("/api/auth/me", headers=_auth(old_token)).status_code == 401
    assert client.get("/api/auth/me", headers=_auth(new_token)).status_code == 200


def test_admin_password_reset_revokes_user_tokens(client, monkeypatch):
    _fresh(monkeypatch)
    admin = client.post("/api/auth/setup", json={"email": "a@test.com", "name": "A", "password": "Password123"}).json()
    user = client.post("/api/auth/register", json={"email": "u@test.com", "name": "U", "password": "Password123"}).json()

    assert client.get("/api/auth/me", headers=_auth(user["access_token"])).status_code == 200
    res = client.patch(
        f"/api/users/{user['user']['id']}",
        headers=_auth(admin["access_token"]),
        json={"password": "ResetPassword123"},
    )
    assert res.status_code == 200
    assert client.get("/api/auth/me", headers=_auth(user["access_token"])).status_code == 401
    # Admin không đổi mật khẩu của chính mình nên token của admin vẫn dùng được
    assert client.get("/api/auth/me", headers=_auth(admin["access_token"])).status_code == 200


def test_tokens_without_version_claim_still_work_until_password_change():
    # Token cấp trước khi có token_version không có claim `ver`: coi là phiên bản 0.
    import jwt

    token = jwt.encode(
        {"sub": "abc", "exp": 4102444800}, security._jwt_secret(), algorithm="HS256"
    )
    assert security.decode_access_token(token) == ("abc", 0)


def test_cors_defaults_to_local_frontend_only(monkeypatch):
    monkeypatch.delenv("CORS_ORIGINS", raising=False)
    assert cors_origins() == ["http://localhost:3000", "http://127.0.0.1:3000"]


def test_cors_never_allows_wildcard(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "*, https://app.example.com/")
    assert cors_origins() == ["https://app.example.com"]
    monkeypatch.setenv("CORS_ORIGINS", "")
    assert cors_origins() == []
