"""Ai đang gọi API (xác thực) và họ được làm gì (phân quyền)."""
from __future__ import annotations

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from ..auth import security, user_store

_bearer = HTTPBearer(auto_error=False)
_UNAUTHORIZED = {"WWW-Authenticate": "Bearer"}


def get_current_user(
    request: Request,
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> user_store.User:
    """User đang đăng nhập, hoặc lỗi 401. User được đọc từ DB mỗi request nên khóa tài khoản
    hay đổi vai trò có hiệu lực ngay.

    Token lấy từ header `Authorization: Bearer` (client API) hoặc cookie HttpOnly (giao diện web).
    Chỉ khi dùng cookie mới cần chống CSRF, vì trình duyệt tự gửi cookie kèm mọi request."""
    from_cookie = False
    if creds is not None:
        token = creds.credentials
    else:
        token = request.cookies.get(security.SESSION_COOKIE)
        from_cookie = True
    if not token:
        raise HTTPException(401, "Chưa đăng nhập.", headers=_UNAUTHORIZED)

    decoded = security.decode_access_token(token)
    user = user_store.get_by_id(decoded[0]) if decoded else None
    if user is None or not user.is_active or user.token_version != decoded[1]:
        raise HTTPException(401, "Phiên đăng nhập không hợp lệ hoặc đã hết hạn.", headers=_UNAUTHORIZED)

    if from_cookie and request.method not in security.SAFE_METHODS:
        if not security.csrf_valid(request.cookies.get(security.CSRF_COOKIE),
                                   request.headers.get(security.CSRF_HEADER)):
            raise HTTPException(403, "Thiếu hoặc sai mã CSRF. Hãy tải lại trang rồi thử lại.")
    return user

def require_roles(*roles: str):
    """Dependency: chỉ cho phép các vai trò được liệt kê, ngược lại 403."""
    def checker(user: user_store.User = Depends(get_current_user)) -> user_store.User:
        if user.role not in roles:
            raise HTTPException(403, "Bạn không có quyền thực hiện thao tác này.")
        return user
    return checker


require_writer = require_roles("admin", "recruiter")
require_admin = require_roles("admin")


def can_modify_job(user: user_store.User, job) -> bool:
    if user.role == "admin":
        return True
    return user.role == "recruiter" and job.owner_id is not None and job.owner_id == user.id


def ensure_can_modify_job(user: user_store.User, job) -> None:
    if not can_modify_job(user, job):
        raise HTTPException(403, "Bạn chỉ được thay đổi job do chính mình tạo.")


def can_modify_candidate(user: user_store.User, job, candidate) -> bool:
    if can_modify_job(user, job):
        return True
    return candidate.owner_id is not None and candidate.owner_id == user.id


def ensure_can_modify_candidate(user: user_store.User, job, candidate) -> None:
    if not can_modify_candidate(user, job, candidate):
        raise HTTPException(403, "Bạn chỉ được xóa CV do chính mình tải lên.")
