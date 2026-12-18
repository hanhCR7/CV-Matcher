"""Quản lý người dùng và nhật ký hoạt động: chỉ admin."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from ..auth import security, user_store
from ..core import audit
from ..core.models import AuditLogOut, CreateUserRequest, UpdateUserRequest, UserOut
from ..core.permissions import require_admin

router = APIRouter(prefix="/api/users", tags=["users"], dependencies=[Depends(require_admin)])
audit_router = APIRouter(prefix="/api/audit-logs", tags=["audit"], dependencies=[Depends(require_admin)])


def _check_role(role: str) -> None:
    if role not in security.ROLES:
        raise HTTPException(400, f"Vai trò không hợp lệ. Chọn một trong: {', '.join(security.ROLES)}.")


@router.get("", response_model=list[UserOut])
def list_users():
    return [u.public() for u in user_store.list_users()]


@router.post("", response_model=UserOut)
def create_user(payload: CreateUserRequest, admin: user_store.User = Depends(require_admin)):
    _check_role(payload.role)
    try:
        email = security.normalize_email(payload.email)
        security.validate_password(payload.password)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    name = payload.name.strip() or email.split("@")[0]
    try:
        user = user_store.create_user(
            email, name, payload.role, security.hash_password(payload.password), email_verified=True
        )
    except user_store.EmailTaken as exc:
        raise HTTPException(409, "Email này đã có tài khoản.") from exc
    audit.record(
        "user.create",
        actor=admin,
        target_id=user.id,
        target_label=user.email,
        detail=f"Tạo tài khoản với vai trò {user.role}",
    )
    return user.public()


@router.patch("/{user_id}", response_model=UserOut)
def update_user(
    user_id: str,
    payload: UpdateUserRequest,
    admin: user_store.User = Depends(require_admin),
):
    if payload.role is not None:
        _check_role(payload.role)
    password_hash = None
    if payload.password is not None:
        try:
            security.validate_password(payload.password)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        password_hash = security.hash_password(payload.password)
    name = payload.name.strip() if payload.name is not None else None
    if name == "":
        raise HTTPException(400, "Tên không được để trống.")

    before = user_store.get_by_id(user_id)
    if before is None:
        raise HTTPException(404, "Không tìm thấy người dùng.")

    try:
        user = user_store.update_user(
            user_id,
            name=name,
            role=payload.role,
            is_active=payload.is_active,
            password_hash=password_hash,
            recruiter_requested_at=payload.recruiter_requested_at,
            email_verified=payload.email_verified,
        )
    except user_store.NotFound as exc:
        raise HTTPException(404, "Không tìm thấy người dùng.") from exc
    except user_store.LastAdmin as exc:
        raise HTTPException(409, "Không thể khóa hoặc hạ quyền quản trị viên cuối cùng.") from exc

    # Ghi nhật ký từng thay đổi rõ ràng để truy vết khi cần.
    if before.recruiter_requested_at is not None and user.role == "recruiter" and before.role != "recruiter":
        audit.record(
            "user.approve_recruiter",
            actor=admin,
            target_id=user.id,
            target_label=user.email,
            detail="Duyệt yêu cầu nâng quyền nhà tuyển dụng",
        )
    elif before.recruiter_requested_at is not None and payload.recruiter_requested_at is False and user.role == before.role:
        audit.record(
            "user.reject_recruiter",
            actor=admin,
            target_id=user.id,
            target_label=user.email,
            detail="Từ chối yêu cầu nâng quyền nhà tuyển dụng",
        )
    elif user.role != before.role:
        audit.record(
            "user.role_change",
            actor=admin,
            target_id=user.id,
            target_label=user.email,
            detail=f"Đổi vai trò: {before.role} -> {user.role}",
        )

    if user.is_active != before.is_active:
        audit.record(
            "user.unlock" if user.is_active else "user.lock",
            actor=admin,
            target_id=user.id,
            target_label=user.email,
            detail="Mở khóa tài khoản" if user.is_active else "Khóa tài khoản",
        )
    if password_hash is not None:
        audit.record(
            "user.password_reset",
            actor=admin,
            target_id=user.id,
            target_label=user.email,
            detail="Quản trị viên đặt lại mật khẩu",
        )
    if user.email_verified and not before.email_verified:
        audit.record(
            "user.verify_email_admin",
            actor=admin,
            target_id=user.id,
            target_label=user.email,
            detail="Quản trị viên xác minh email thủ công",
        )

    return user.public()


@audit_router.get("", response_model=list[AuditLogOut])
def get_audit_logs(limit: int = 200, action: str | None = None):
    return audit.list_logs(limit=limit, action=action)
