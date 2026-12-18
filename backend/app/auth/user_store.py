"""User accounts, stored in PostgreSQL alongside jobs and candidates."""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Mapping

from psycopg import errors as pg_errors

from ..core import db
from ..core.models import UserOut

# Khóa tư vấn (advisory lock) cấp giao dịch để tuần tự hóa bước tạo admin đầu tiên (`/api/auth/setup`)
_FIRST_ADMIN_ADVISORY_LOCK_KEY = 1001


class EmailTaken(Exception):
    """Another account already uses this email."""


class LastAdmin(Exception):
    """The change would leave the system without any active admin."""


class NotFound(Exception):
    pass


class GoogleTaken(Exception):
    """This Google account is already linked to another user."""


@dataclass
class User:
    id: str
    email: str
    name: str
    role: str
    password_hash: str | None
    google_sub: str | None
    is_active: bool
    created_at: datetime
    recruiter_requested_at: datetime | None = None
    token_version: int = 0  # tăng lên khi đổi mật khẩu để thu hồi mọi token đã cấp
    email_verified: bool = False

    def public(self) -> UserOut:
        return UserOut(
            id=self.id,
            email=self.email,
            name=self.name,
            role=self.role,
            is_active=self.is_active,
            created_at=self.created_at,
            recruiter_requested_at=self.recruiter_requested_at is not None,
            email_verified=self.email_verified,
        )


def _as_opt_datetime(value: datetime | str | None) -> datetime | None:
    if value is None or isinstance(value, datetime):
        return value
    return datetime.fromisoformat(value)


def _row_to_user(row: Mapping[str, Any]) -> User:
    created = _as_opt_datetime(row["created_at"])
    assert created is not None
    return User(
        id=row["id"],
        email=row["email"],
        name=row["name"],
        role=row["role"],
        password_hash=row.get("password_hash"),
        google_sub=row.get("google_sub"),
        is_active=bool(row["is_active"]),
        created_at=created,
        recruiter_requested_at=_as_opt_datetime(row.get("recruiter_requested_at")),
        token_version=int(row.get("token_version") or 0),
        email_verified=bool(row.get("email_verified")),
    )


def count_users() -> int:
    with db.get_conn() as conn:
        row = conn.execute("SELECT COUNT(*)::int AS cnt FROM users").fetchone()
        return int(row["cnt"]) if row else 0


def get_by_id(user_id: str) -> User | None:
    with db.get_conn() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = %s", (user_id,)).fetchone()
    return _row_to_user(row) if row else None


def get_by_email(email: str) -> User | None:
    with db.get_conn() as conn:
        row = conn.execute("SELECT * FROM users WHERE email = %s", (email,)).fetchone()
    return _row_to_user(row) if row else None


def list_users() -> list[User]:
    with db.get_conn() as conn:
        rows = conn.execute("SELECT * FROM users ORDER BY created_at ASC").fetchall()
    return [_row_to_user(r) for r in rows]


_COLUMNS = "id, email, name, role, password_hash, google_sub, is_active, created_at, email_verified"


def _insert_params(
    email: str,
    name: str,
    role: str,
    password_hash: str | None,
    google_sub: str | None,
    email_verified: bool,
) -> tuple[Any, ...]:
    return (
        str(uuid.uuid4()),
        email,
        name,
        role,
        password_hash,
        google_sub,
        True,
        datetime.now(timezone.utc),
        bool(email_verified),
    )


def create_user(
    email: str,
    name: str,
    role: str,
    password_hash: str | None = None,
    google_sub: str | None = None,
    *,
    email_verified: bool = False,
) -> User:
    params = _insert_params(email, name, role, password_hash, google_sub, email_verified)
    try:
        with db.get_conn() as conn:
            row = conn.execute(
                f"INSERT INTO users ({_COLUMNS}) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING *",
                params,
            ).fetchone()
    except pg_errors.UniqueViolation as exc:
        raise EmailTaken(email) from exc
    assert row is not None
    return _row_to_user(row)


def create_first_admin(email: str, name: str, password_hash: str) -> User | None:
    """Tạo admin đầu tiên, chỉ khi chưa có user nào.
    Khóa `pg_advisory_xact_lock` đảm bảo hai request `/setup` đồng thời dưới mức READ COMMITTED
    được tuần tự hóa tuyệt đối và không thể cùng lúc tạo hai admin đầu tiên.
    """
    params = _insert_params(email, name, "admin", password_hash, None, True)
    with db.get_conn() as conn:
        conn.execute("SELECT pg_advisory_xact_lock(%s)", (_FIRST_ADMIN_ADVISORY_LOCK_KEY,))
        row = conn.execute(
            f"INSERT INTO users ({_COLUMNS}) "
            "SELECT %s, %s, %s, %s, %s, %s, %s, %s, %s "
            "WHERE NOT EXISTS (SELECT 1 FROM users) "
            "RETURNING *",
            params,
        ).fetchone()
    return _row_to_user(row) if row else None


def update_user(
    user_id: str,
    *,
    name: str | None = None,
    role: str | None = None,
    is_active: bool | None = None,
    password_hash: str | None = None,
    recruiter_requested_at: bool | None = None,
    email_verified: bool | None = None,
) -> User:
    """Cập nhật user. Từ chối hạ quyền hoặc khóa admin đang hoạt động cuối cùng.

    Khóa `FOR UPDATE` trên tập các admin đang hoạt động đảm bảo hai admin cùng lúc hạ quyền nhau
    không thể cùng thành công trên PostgreSQL MVCC.
    """
    with db.get_conn() as conn:
        # Khóa toàn bộ các dòng admin đang hoạt động theo thứ tự id cố định để tránh deadlock
        active_admins = conn.execute(
            "SELECT id FROM users WHERE role = 'admin' AND is_active = TRUE ORDER BY id FOR UPDATE"
        ).fetchall()
        row = conn.execute("SELECT * FROM users WHERE id = %s FOR UPDATE", (user_id,)).fetchone()
        if row is None:
            raise NotFound(user_id)
        target = _row_to_user(row)

        new_role = role if role is not None else target.role
        new_active = is_active if is_active is not None else target.is_active
        loses_admin = target.role == "admin" and target.is_active and (new_role != "admin" or not new_active)
        if loses_admin:
            other_admins = [a for a in active_admins if a["id"] != user_id]
            if not other_admins:
                raise LastAdmin(user_id)

        requested_at = target.recruiter_requested_at
        if role is not None and role != target.role:
            requested_at = None
        if recruiter_requested_at is False:
            requested_at = None
        elif recruiter_requested_at is True and requested_at is None:
            requested_at = datetime.now(timezone.utc)

        # Đổi mật khẩu => tăng token_version để các token đã cấp hết hiệu lực ngay lập tức.
        new_version = target.token_version + (1 if password_hash is not None else 0)
        new_verified = email_verified if email_verified is not None else target.email_verified

        updated_row = conn.execute(
            """UPDATE users
               SET name = %s,
                   role = %s,
                   is_active = %s,
                   password_hash = %s,
                   recruiter_requested_at = %s,
                   token_version = %s,
                   email_verified = %s
               WHERE id = %s
               RETURNING *""",
            (
                name if name is not None else target.name,
                new_role,
                bool(new_active),
                password_hash if password_hash is not None else target.password_hash,
                requested_at,
                new_version,
                bool(new_verified),
                user_id,
            ),
        ).fetchone()
    assert updated_row is not None
    return _row_to_user(updated_row)


def get_by_google_sub(sub: str) -> User | None:
    with db.get_conn() as conn:
        row = conn.execute("SELECT * FROM users WHERE google_sub = %s", (sub,)).fetchone()
    return _row_to_user(row) if row else None


def link_google(user_id: str, sub: str) -> User:
    """Gắn tài khoản Google vào user. Raises GoogleTaken nếu Google này đã gắn với user khác."""
    try:
        with db.get_conn() as conn:
            row = conn.execute(
                "UPDATE users SET google_sub = %s, email_verified = TRUE WHERE id = %s RETURNING *",
                (sub, user_id),
            ).fetchone()
    except pg_errors.UniqueViolation as exc:
        raise GoogleTaken(sub) from exc
    if row is None:
        raise NotFound(user_id)
    return _row_to_user(row)
