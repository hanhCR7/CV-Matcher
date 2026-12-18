"""Phiên đăng nhập bằng cookie HttpOnly và chống CSRF (double-submit)."""
from __future__ import annotations

from app.auth import security
from app.core.permissions import get_current_user
from app.main import app


def _fresh(monkeypatch):
    app.dependency_overrides.pop(get_current_user, None)
    security.login_throttle._failures.clear()
    security.register_throttle._failures.clear()
    monkeypatch.delenv("ADMIN_EMAIL", raising=False)
    monkeypatch.delenv("COOKIE_SECURE", raising=False)
    monkeypatch.setenv("ALLOW_REGISTRATION", "true")


def _setup(client):
    res = client.post(
        "/api/auth/setup", json={"email": "a@test.com", "name": "A", "password": "Password123"}
    )
    assert res.status_code == 200, res.text
    return res


def _cookie_flags(res, name):
    for header in res.headers.get_list("set-cookie"):
        if header.startswith(f"{name}="):
            return header.lower()
    raise AssertionError(f"không thấy cookie {name}")


def test_login_sets_httponly_session_cookie_and_readable_csrf_cookie(client, monkeypatch):
    _fresh(monkeypatch)
    res = _setup(client)

    session = _cookie_flags(res, security.SESSION_COOKIE)
    csrf = _cookie_flags(res, security.CSRF_COOKIE)
    assert "httponly" in session and "samesite=lax" in session
    assert "httponly" not in csrf  # JS phải đọc được để gửi lại qua header
    assert "secure" not in session  # mặc định tắt Secure để chạy được trên http://localhost


def test_cookie_secure_flag_follows_env(client, monkeypatch):
    _fresh(monkeypatch)
    monkeypatch.setenv("COOKIE_SECURE", "true")
    res = _setup(client)
    assert "secure" in _cookie_flags(res, security.SESSION_COOKIE)
    assert "secure" in _cookie_flags(res, security.CSRF_COOKIE)


def test_cookie_alone_authenticates_reads(client, monkeypatch):
    _fresh(monkeypatch)
    _setup(client)  # cookie nằm trong client, không gửi Authorization
    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["email"] == "a@test.com"


def test_cookie_writes_require_matching_csrf_header(client, monkeypatch):
    _fresh(monkeypatch)
    _setup(client)
    body = {"current_password": "Password123", "new_password": "NewPassword123"}

    assert client.post("/api/auth/change-password", json=body).status_code == 403
    wrong = client.post("/api/auth/change-password", json=body, headers={"X-CSRF-Token": "sai"})
    assert wrong.status_code == 403

    token = client.cookies.get(security.CSRF_COOKIE)
    ok = client.post("/api/auth/change-password", json=body, headers={"X-CSRF-Token": token})
    assert ok.status_code == 200, ok.text


def test_bearer_token_does_not_need_csrf(client, monkeypatch):
    _fresh(monkeypatch)
    token = _setup(client).json()["access_token"]
    # Dù cookie vẫn nằm trong client, đã gửi Bearer thì đi theo đường Bearer (không phải CSRF).
    res = client.post(
        "/api/auth/change-password",
        headers={"Authorization": f"Bearer {token}"},
        json={"current_password": "Password123", "new_password": "NewPassword123"},
    )
    assert res.status_code == 200, res.text


def test_change_password_rotates_cookie_so_session_survives(client, monkeypatch):
    _fresh(monkeypatch)
    _setup(client)
    token = client.cookies.get(security.CSRF_COOKIE)
    res = client.post(
        "/api/auth/change-password",
        headers={"X-CSRF-Token": token},
        json={"current_password": "Password123", "new_password": "NewPassword123"},
    )
    assert res.status_code == 200
    assert client.get("/api/auth/me").status_code == 200  # cookie mới có token_version mới


def test_logout_clears_cookies(client, monkeypatch):
    _fresh(monkeypatch)
    _setup(client)
    assert client.get("/api/auth/me").status_code == 200

    res = client.post("/api/auth/logout")
    assert res.status_code == 200
    assert client.cookies.get(security.SESSION_COOKIE) is None
    assert client.cookies.get(security.CSRF_COOKIE) is None
    assert client.get("/api/auth/me").status_code == 401


def test_logout_works_without_a_session(client, monkeypatch):
    _fresh(monkeypatch)
    assert client.post("/api/auth/logout").status_code == 200
