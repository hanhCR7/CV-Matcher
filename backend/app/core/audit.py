"""Nhật ký hoạt động (Audit Log) lưu trên PostgreSQL: ghi nhận thao tác quản trị / phân quyền."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Mapping

from . import db
from .models import AuditLogOut
from ..auth import user_store


def _as_datetime(value: datetime | str) -> datetime:
    if isinstance(value, datetime):
        return value
    return datetime.fromisoformat(value)


def _row_to_audit(row: Mapping[str, Any]) -> AuditLogOut:
    return AuditLogOut(
        id=row["id"],
        actor_id=row.get("actor_id"),
        actor_email=row["actor_email"],
        action=row["action"],
        target_id=row.get("target_id"),
        target_label=row.get("target_label") or "",
        detail=row.get("detail") or "",
        created_at=_as_datetime(row["created_at"]),
    )


def record(
    action: str,
    *,
    actor: user_store.User | None = None,
    actor_email: str | None = None,
    target_id: str | None = None,
    target_label: str = "",
    detail: str = "",
) -> AuditLogOut:
    log_id = str(uuid.uuid4())
    created_at = datetime.now(timezone.utc)
    resolved_id = actor.id if actor else None
    resolved_email = actor.email if actor else (actor_email or "system")
    with db.get_conn() as conn:
        conn.execute(
            """INSERT INTO audit_logs (id, actor_id, actor_email, action, target_id, target_label, detail, created_at)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s)""",
            (log_id, resolved_id, resolved_email, action, target_id, target_label, detail, created_at),
        )
    return AuditLogOut(
        id=log_id,
        actor_id=resolved_id,
        actor_email=resolved_email,
        action=action,
        target_id=target_id,
        target_label=target_label,
        detail=detail,
        created_at=created_at,
    )


def list_logs(*, limit: int = 200, action: str | None = None) -> list[AuditLogOut]:
    safe_limit = max(1, min(1000, limit))
    with db.get_conn() as conn:
        if action:
            rows = conn.execute(
                "SELECT * FROM audit_logs WHERE action = %s ORDER BY created_at DESC LIMIT %s",
                (action, safe_limit),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT %s",
                (safe_limit,),
            ).fetchall()
    return [_row_to_audit(r) for r in rows]
