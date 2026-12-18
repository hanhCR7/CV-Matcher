"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ROLE_LABEL, useAuth } from "@/lib/auth";
import { createUser, listUsers, updateUser } from "@/lib/admin";
import { errorMessage, formatDate } from "@/lib/jobs";
import type { Role, User } from "@/lib/types";
import { Alert, Button, controlBaseClass, Field, SearchInput, SelectField, Skeleton } from "@/components/ui";
import { Card, Chip, EmptyState } from "@/components/jobs/bits";

type RoleFilter = "all" | Role;
type StatusFilter = "all" | "active" | "inactive" | "pending";

export default function AdminUsersPage() {
  const { user: currentUser, refreshUser } = useAuth();
  const [users, setUsers] = useState<User[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const [showCreate, setShowCreate] = useState(false);
  const [resetId, setResetId] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");

  const load = useCallback(async (isRefresh = false) => {
    setError("");
    if (isRefresh) setRefreshing(true);
    try {
      setUsers(await listUsers());
    } catch (err) {
      setError(errorMessage(err));
      setUsers((prev) => prev ?? []);
    } finally {
      if (isRefresh) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    listUsers()
      .then((data) => {
        if (active) setUsers(data);
      })
      .catch((err) => {
        if (!active) return;
        setError(errorMessage(err));
        setUsers([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (users ?? []).filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (statusFilter === "active" && !u.is_active) return false;
      if (statusFilter === "inactive" && u.is_active) return false;
      if (statusFilter === "pending" && !(u.role === "viewer" && u.recruiter_requested_at)) return false;
      if (!q) return true;
      return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
    });
  }, [users, query, roleFilter, statusFilter]);

  async function patchUser(target: User, payload: Parameters<typeof updateUser>[1], successMsg: string) {
    setBusyId(target.id);
    setError("");
    setOk("");
    try {
      const updated = await updateUser(target.id, payload);
      setUsers((prev) => (prev ? prev.map((u) => (u.id === target.id ? updated : u)) : prev));
      setOk(successMsg);
      if (target.id === currentUser?.id) await refreshUser();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  async function onResetPassword(e: FormEvent, target: User) {
    e.preventDefault();
    if (!newPassword) return;
    await patchUser(target, { password: newPassword }, `Đã đặt lại mật khẩu cho ${target.email}.`);
    setResetId(null);
    setNewPassword("");
  }

  const hasFilters = query.trim().length > 0 || roleFilter !== "all" || statusFilter !== "all";

  return (
    <div data-testid="admin-users-page" className="mx-auto max-w-6xl animate-fade-up">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2">
            <h1 className="font-display text-2xl font-bold tracking-tight sm:text-[28px]">Quản lý người dùng</h1>
            {users !== null && (
              <span className="rounded-full border border-line bg-subtle px-2.5 py-0.5 text-xs font-semibold tabular-nums text-soft">
                {users.length}
              </span>
            )}
          </div>
          <p className="mt-1.5 text-sm text-soft">
            Phân quyền tài khoản, duyệt yêu cầu nhà tuyển dụng, đặt lại mật khẩu và khóa/mở tài khoản.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" small onClick={() => load(true)} loading={refreshing}>
            Làm mới
          </Button>
          <Button small onClick={() => setShowCreate((v) => !v)}>
            {showCreate ? "Đóng form" : "+ Tạo tài khoản"}
          </Button>
        </div>
      </div>

      {showCreate && (
        <CreateUserForm
          onCreated={(created) => {
            setUsers((prev) => (prev ? [created, ...prev] : [created]));
            setShowCreate(false);
            setOk(`Đã tạo tài khoản ${created.email}.`);
          }}
          onCancel={() => setShowCreate(false)}
        />
      )}

      {/* Filter Bar */}
      <div className="overlay-glass sticky top-[54px] z-20 mt-6 flex flex-col gap-2.5 rounded-[14px] border p-2.5 sm:flex-row sm:flex-wrap sm:items-center md:top-3">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Tìm theo tên hoặc email…"
          ariaLabel="Tìm người dùng"
          className="min-w-0 flex-1"
        />
        <div className="flex flex-wrap gap-2.5">
          <SelectField
            className="w-full sm:w-44"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
            aria-label="Lọc vai trò"
          >
            <option value="all">Tất cả vai trò</option>
            <option value="admin">{ROLE_LABEL.admin}</option>
            <option value="recruiter">{ROLE_LABEL.recruiter}</option>
            <option value="viewer">{ROLE_LABEL.viewer}</option>
          </SelectField>
          <SelectField
            className="w-full sm:w-52"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            aria-label="Lọc trạng thái"
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="active">Đang hoạt động</option>
            <option value="inactive">Đã khóa</option>
            <option value="pending">Chờ duyệt nhà tuyển dụng</option>
          </SelectField>
        </div>
      </div>

      <div className="mt-4 empty:hidden">
        {error && (
          <Alert
            action={
              <Button variant="secondary" small onClick={() => load(true)} loading={refreshing}>
                Thử lại
              </Button>
            }
          >
            {error}
          </Alert>
        )}
        {ok && <Alert kind="ok">{ok}</Alert>}
      </div>

      <div className="mt-4">
        {users === null ? (
          <TableSkeleton rows={5} />
        ) : visible.length === 0 ? (
          <EmptyState
            title="Không tìm thấy người dùng nào"
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  small
                  onClick={() => {
                    setQuery("");
                    setRoleFilter("all");
                    setStatusFilter("all");
                  }}
                >
                  Đặt lại bộ lọc
                </Button>
              ) : undefined
            }
          >
            Thử đổi từ khóa tìm kiếm hoặc điều chỉnh bộ lọc vai trò / trạng thái.
          </EmptyState>
        ) : (
          <div className="bento-float overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead className="border-b border-line bg-subtle/60 text-xs font-semibold text-soft">
                <tr>
                  <th className="px-4 py-3">Người dùng</th>
                  <th className="px-4 py-3">Vai trò</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3">Ngày tạo</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visible.map((u) => {
                  const isSelf = u.id === currentUser?.id;
                  const busy = busyId === u.id;
                  const pending = u.role === "viewer" && u.recruiter_requested_at;
                  return (
                    <tr
                      key={u.id}
                      className={`transition-colors hover:bg-subtle/35 ${!u.is_active ? "opacity-65" : ""}`}
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
                          <span>{u.name}</span>
                          {isSelf && <Chip tone="info">Bạn</Chip>}
                          {pending && <Chip tone="amber">Xin lên nhà tuyển dụng</Chip>}
                          {!u.email_verified && <Chip>Chưa xác minh email</Chip>}
                        </div>
                        <div className="mt-0.5 text-xs text-soft">{u.email}</div>
                        {resetId === u.id && (
                          <form
                            onSubmit={(e) => onResetPassword(e, u)}
                            className="mt-2.5 flex flex-wrap items-center gap-2"
                          >
                            <input
                              type="password"
                              className={`${controlBaseClass} h-9 w-48 py-1.5 text-xs`}
                              placeholder="Mật khẩu mới…"
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              minLength={6}
                              required
                            />
                            <Button type="submit" small loading={busy}>
                              Lưu
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              small
                              onClick={() => {
                                setResetId(null);
                                setNewPassword("");
                              }}
                            >
                              Hủy
                            </Button>
                          </form>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <SelectField
                          aria-label={`Vai trò của ${u.email}`}
                          className="h-9 w-auto py-1.5 text-xs"
                          value={u.role}
                          disabled={busy}
                          onChange={(e) => {
                            const role = e.target.value as Role;
                            patchUser(
                              u,
                              role === "recruiter" && u.recruiter_requested_at
                                ? { role, recruiter_requested_at: false }
                                : { role },
                              `Đã đổi vai trò ${u.email} thành ${ROLE_LABEL[role]}.`,
                            );
                          }}
                        >
                          <option value="admin">{ROLE_LABEL.admin}</option>
                          <option value="recruiter">{ROLE_LABEL.recruiter}</option>
                          <option value="viewer">{ROLE_LABEL.viewer}</option>
                        </SelectField>
                      </td>
                      <td className="px-4 py-3.5">
                        {u.is_active ? <Chip tone="accent">Hoạt động</Chip> : <Chip tone="danger">Đã khóa</Chip>}
                      </td>
                      <td className="px-4 py-3.5 text-xs tabular-nums text-soft">{formatDate(u.created_at)}</td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {pending && (
                            <>
                              <Button
                                small
                                loading={busy}
                                onClick={() =>
                                  patchUser(
                                    u,
                                    { role: "recruiter", recruiter_requested_at: false },
                                    `Đã duyệt ${u.email} lên nhà tuyển dụng.`,
                                  )
                                }
                              >
                                Duyệt
                              </Button>
                              <Button
                                variant="secondary"
                                small
                                disabled={busy}
                                onClick={() =>
                                  patchUser(u, { recruiter_requested_at: false }, `Đã từ chối yêu cầu của ${u.email}.`)
                                }
                              >
                                Từ chối
                              </Button>
                            </>
                          )}
                          {!u.email_verified && (
                            <Button
                              variant="secondary"
                              small
                              disabled={busy}
                              onClick={() =>
                                patchUser(u, { email_verified: true }, `Đã xác minh email cho ${u.email}.`)
                              }
                            >
                              Xác minh email
                            </Button>
                          )}
                          <Button
                            variant="secondary"
                            small
                            disabled={busy}
                            onClick={() => {
                              setResetId(resetId === u.id ? null : u.id);
                              setNewPassword("");
                            }}
                          >
                            Đặt lại MK
                          </Button>
                          {!isSelf && (
                            <Button
                              variant={u.is_active ? "danger" : "secondary"}
                              small
                              disabled={busy}
                              onClick={() =>
                                patchUser(
                                  u,
                                  { is_active: !u.is_active },
                                  u.is_active
                                    ? `Đã khóa tài khoản ${u.email}.`
                                    : `Đã mở khóa tài khoản ${u.email}.`,
                                )
                              }
                            >
                              {u.is_active ? "Khóa" : "Mở khóa"}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function CreateUserForm({ onCreated, onCancel }: { onCreated: (u: User) => void; onCancel: () => void }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("recruiter");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const created = await createUser({ email, name, role, password });
      onCreated(created);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Card className="mt-5 animate-fade-up">
      <h2 className="font-display text-lg font-bold">Tạo tài khoản mới</h2>
      <form onSubmit={onSubmit} className="mt-4">
        {error && <Alert>{error}</Alert>}
        <div className="grid gap-x-4 md:grid-cols-2">
          <Field
            id="cu-email"
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <Field
            id="cu-name"
            label="Họ tên"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Không bắt buộc"
          />
          <SelectField
            id="cu-role"
            label="Vai trò"
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
          >
            <option value="viewer">{ROLE_LABEL.viewer}</option>
            <option value="recruiter">{ROLE_LABEL.recruiter}</option>
            <option value="admin">{ROLE_LABEL.admin}</option>
          </SelectField>
          <Field
            id="cu-password"
            label="Mật khẩu"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={6}
            required
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" small onClick={onCancel} disabled={busy}>
            Hủy
          </Button>
          <Button type="submit" small loading={busy}>
            {busy ? "Đang tạo…" : "Tạo tài khoản"}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function TableSkeleton({ rows }: { rows: number }) {
  return (
    <div className="bento-float overflow-hidden p-4" role="status" aria-label="Đang tải danh sách…">
      <div className="space-y-3.5">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center justify-between gap-4">
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-3 w-36" />
            </div>
            <Skeleton className="h-7 w-24 rounded-xl" />
            <Skeleton className="h-6 w-20 rounded-full" />
            <Skeleton className="h-7 w-28 rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}
