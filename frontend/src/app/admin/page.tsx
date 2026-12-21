"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { listAuditLogs, listUsers, updateUser } from "@/lib/admin";
import { errorMessage, formatDate, listJobs } from "@/lib/jobs";
import type { AuditLog, Job, User } from "@/lib/types";
import { Alert, Button, ButtonLink, Skeleton } from "@/components/ui";
import { Chip, EmptyState } from "@/components/jobs/bits";

const AUDIT_ACTION_META: Record<
  string,
  { label: string; tone: "default" | "accent" | "positive" | "info" | "amber" | "danger" }
> = {
  "admin.setup": { label: "Thiết lập admin", tone: "info" },
  "user.create": { label: "Tạo tài khoản", tone: "accent" },
  "user.request_recruiter": { label: "Xin quyền NTD", tone: "amber" },
  "user.approve_recruiter": { label: "Duyệt quyền NTD", tone: "positive" },
  "user.reject_recruiter": { label: "Từ chối quyền NTD", tone: "amber" },
  "user.role_change": { label: "Đổi vai trò", tone: "info" },
  "user.lock": { label: "Khóa tài khoản", tone: "danger" },
  "user.unlock": { label: "Mở khóa tài khoản", tone: "positive" },
  "user.password_reset": { label: "Đặt lại mật khẩu", tone: "amber" },
  "user.password_reset_self": { label: "Tự đặt lại MK", tone: "info" },
  "user.verify_email": { label: "Xác minh email", tone: "positive" },
  "user.verify_email_admin": { label: "Admin xác minh email", tone: "info" },
  "user.google_link": { label: "Gắn Google", tone: "info" },
  "user.google_auto_link": { label: "Tự gắn Google", tone: "info" },
  "candidate.status_change": { label: "Chuyển vòng CV", tone: "accent" },
  "candidate.auto_triage": { label: "Sàng lọc nhanh AI", tone: "positive" },
  "candidate.interview_guide": { label: "Sinh câu hỏi PV", tone: "info" },
  "job.weights_change": { label: "Đổi tỷ lệ chấm", tone: "info" },
  "job.delete": { label: "Xóa vị trí", tone: "danger" },
};

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function AdminOverviewPage() {
  const [users, setUsers] = useState<User[] | null>(null);
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    setError("");
    if (isRefresh) setRefreshing(true);
    try {
      const [u, j, a] = await Promise.all([
        listUsers(),
        listJobs(),
        listAuditLogs({ limit: 8 }).catch(() => [] as AuditLog[]),
      ]);
      setUsers(u);
      setJobs(j);
      setLogs(a);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      if (isRefresh) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      listUsers(),
      listJobs(),
      listAuditLogs({ limit: 8 }).catch(() => [] as AuditLog[]),
    ])
      .then(([u, j, a]) => {
        if (!active) return;
        setUsers(u);
        setJobs(j);
        setLogs(a);
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      });
    return () => {
      active = false;
    };
  }, []);

  const stats = useMemo(() => {
    const uList = users ?? [];
    const jList = jobs ?? [];
    const lockedUsers = uList.filter((u) => !u.is_active).length;
    const unverifiedUsers = uList.filter((u) => !u.email_verified).length;
    return {
      totalUsers: uList.length,
      activeUsers: uList.filter((u) => u.is_active).length,
      lockedUsers,
      unverifiedUsers,
      admins: uList.filter((u) => u.role === "admin").length,
      recruiters: uList.filter((u) => u.role === "recruiter").length,
      viewers: uList.filter((u) => u.role === "viewer").length,
      pendingRecruiters: uList.filter((u) => u.role === "viewer" && u.recruiter_requested_at),
      totalJobs: jList.length,
      jobsWithCvs: jList.filter((j) => j.candidate_count > 0).length,
      totalCandidates: jList.reduce((sum, j) => sum + j.candidate_count, 0),
    };
  }, [users, jobs]);

  const userById = useMemo(() => new Map((users ?? []).map((u) => [u.id, u])), [users]);

  async function handleRequest(userId: string, approve: boolean) {
    setBusyId(userId);
    setError("");
    try {
      const updated = await updateUser(
        userId,
        approve
          ? { role: "recruiter", recruiter_requested_at: false }
          : { recruiter_requested_at: false },
      );
      setUsers((prev) => (prev ? prev.map((u) => (u.id === userId ? updated : u)) : prev));
      // Làm mới nhẹ luồng audit để thấy ngay hành động xét duyệt
      listAuditLogs({ limit: 8 })
        .then(setLogs)
        .catch(() => {});
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  if (users === null || jobs === null) {
    return error ? (
      <div className="mx-auto max-w-6xl animate-fade-up">
        <Alert
          action={
            <Button variant="secondary" small onClick={() => load(true)} loading={refreshing}>
              Thử lại
            </Button>
          }
        >
          {error}
        </Alert>
      </div>
    ) : (
      <AdminOverviewSkeleton />
    );
  }

  const recentJobs = jobs.slice(0, 6);
  const pct = (n: number) =>
    stats.totalUsers > 0 ? `${((n / stats.totalUsers) * 100).toFixed(1)}%` : "0%";

  return (
    <div data-testid="admin-page" className="mx-auto max-w-6xl animate-fade-up">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-danger/25 bg-danger-soft px-3 py-0.75 text-xs font-semibold text-danger">
            <span className="h-1.75 w-1.75 rounded-full bg-danger" aria-hidden="true" />
            <span>Bàn điều hành hệ thống · RBAC & Audit</span>
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-[27px]">
            Tổng quan quản trị hệ thống
          </h1>
          <p className="mt-1.5 text-sm text-soft">
            Giám sát phân quyền tài khoản, xét duyệt yêu cầu Nhà tuyển dụng và theo dõi toàn bộ hoạt động sàng lọc AI.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" small onClick={() => load(true)} loading={refreshing}>
            Làm mới
          </Button>
          <ButtonLink href="/jobs" small>
            Mở bàn tuyển dụng →
          </ButtonLink>
        </div>
      </div>

      {error && (
        <div className="mt-5">
          <Alert>{error}</Alert>
        </div>
      )}

      {/* ==================== TOP BENTO: SYSTEM PULSE + SPATIAL APPROVAL STACK ==================== */}
      <section className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-[1.42fr_1fr]">
        {/* Left Bento: 4 KPIs + User Role Distribution Bar */}
        <div className="bento-float p-5 sm:p-5.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-[15px] font-bold text-ink">
                Chỉ số sức khỏe & Phân bổ người dùng
              </h2>
              <p className="mt-0.5 text-xs text-soft">
                Tổng hợp thời gian thực trên toàn bộ tài khoản và vị trí JD
              </p>
            </div>
            <Chip tone="positive" className="tabular-nums">
              {stats.activeUsers}/{stats.totalUsers} tài khoản hoạt động
            </Chip>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <Link
              href="/admin/users"
              className="rounded-[12px] border border-line bg-subtle/45 px-3 py-2.5 transition-colors hover:border-line-strong"
            >
              <div className="text-[11.5px] font-semibold text-soft">Tổng tài khoản</div>
              <div className="mt-1 flex items-baseline justify-between gap-1.5">
                <span className="font-display text-2xl font-bold tabular-nums text-ink">
                  {stats.totalUsers}
                </span>
                {stats.lockedUsers > 0 && (
                  <span className="rounded-[5px] bg-danger-soft px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums text-danger">
                    {stats.lockedUsers} khóa
                  </span>
                )}
              </div>
            </Link>

            <Link
              href="/admin/users"
              className={`rounded-[12px] border px-3 py-2.5 transition-colors ${
                stats.pendingRecruiters.length > 0
                  ? "border-amber/35 bg-amber-soft hover:border-amber"
                  : "border-line bg-subtle/45 hover:border-line-strong"
              }`}
            >
              <div
                className={`text-[11.5px] font-semibold ${
                  stats.pendingRecruiters.length > 0 ? "text-amber" : "text-soft"
                }`}
              >
                Xin quyền NTD
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-1.5">
                <span
                  className={`font-display text-2xl font-bold tabular-nums ${
                    stats.pendingRecruiters.length > 0 ? "text-amber" : "text-ink"
                  }`}
                >
                  {stats.pendingRecruiters.length}
                </span>
                <span
                  className={`rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-semibold ${
                    stats.pendingRecruiters.length > 0
                      ? "bg-amber/15 text-amber"
                      : "bg-subtle text-soft"
                  }`}
                >
                  {stats.pendingRecruiters.length > 0 ? "Chờ duyệt" : "Đã sạch"}
                </span>
              </div>
            </Link>

            <Link
              href="/admin/jobs"
              className="rounded-[12px] border border-line bg-subtle/45 px-3 py-2.5 transition-colors hover:border-line-strong"
            >
              <div className="text-[11.5px] font-semibold text-soft">Tổng vị trí JD</div>
              <div className="mt-1 flex items-baseline justify-between gap-1.5">
                <span className="font-display text-2xl font-bold tabular-nums text-accent">
                  {stats.totalJobs}
                </span>
                <span className="rounded-[5px] bg-accent-soft px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums text-accent">
                  {stats.jobsWithCvs} có CV
                </span>
              </div>
            </Link>

            <div className="rounded-[12px] border border-line bg-subtle/45 px-3 py-2.5">
              <div className="text-[11.5px] font-semibold text-soft">Tổng CV đối chiếu</div>
              <div className="mt-1 flex items-baseline justify-between gap-1.5">
                <span className="font-display text-2xl font-bold tabular-nums text-positive">
                  {stats.totalCandidates}
                </span>
                <span className="rounded-[5px] bg-positive-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-positive">
                  Toàn cục
                </span>
              </div>
            </div>
          </div>

          {/* Role Composition Bar */}
          <div className="mt-4 border-t border-line pt-3.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-ink">Cơ cấu phân quyền 3 vai trò (RBAC)</span>
              {stats.unverifiedUsers > 0 && (
                <span className="text-soft">
                  <b className="tabular-nums text-amber">{stats.unverifiedUsers}</b> tài khoản chưa xác minh email
                </span>
              )}
            </div>
            <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-subtle" aria-hidden="true">
              {stats.admins > 0 && <div className="bg-danger" style={{ width: pct(stats.admins) }} />}
              {stats.recruiters > 0 && <div className="bg-accent" style={{ width: pct(stats.recruiters) }} />}
              {stats.viewers > 0 && <div className="bg-slate-400" style={{ width: pct(stats.viewers) }} />}
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs text-soft">
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <span className="h-2 w-2 rounded-[2.5px] bg-danger" aria-hidden="true" />
                Quản trị viên ({stats.admins})
              </span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <span className="h-2 w-2 rounded-[2.5px] bg-accent" aria-hidden="true" />
                Nhà tuyển dụng ({stats.recruiters})
              </span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <span className="h-2 w-2 rounded-[2.5px] bg-slate-400" aria-hidden="true" />
                Ứng viên ({stats.viewers})
              </span>
            </div>
          </div>
        </div>

        {/* Right Bento: Hàng đợi xét duyệt quyền Nhà tuyển dụng */}
        <div className="bento-float bento-triage-deck flex flex-col justify-between p-5 sm:p-5.5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-[15px] font-bold text-ink">
                  Yêu cầu quyền Nhà tuyển dụng
                </h2>
                {stats.pendingRecruiters.length > 0 && (
                  <Chip tone="amber">{stats.pendingRecruiters.length}</Chip>
                )}
              </div>
              <Link href="/admin/users" className="text-xs font-semibold text-accent hover:underline">
                Tất cả user →
              </Link>
            </div>
            <p className="mt-0.5 text-xs text-soft">
              Xét duyệt nhanh để cấp quyền tạo JD và sàng lọc CV hàng loạt
            </p>
          </div>

          <div className="my-3.5">
            {stats.pendingRecruiters.length === 0 ? (
              <div className="spatial-perspective relative flex h-24 items-center justify-center">
                <div
                  aria-hidden="true"
                  className="spatial-stack-mid pointer-events-none absolute h-16 w-[94%] rounded-[12px] border border-line bg-card"
                />
                <div className="spatial-stack-front overlay-glass relative z-10 flex w-full items-center justify-between gap-3 rounded-[12px] border px-3.5 py-3 text-xs">
                  <div>
                    <div className="font-semibold text-ink">Không có yêu cầu chờ duyệt</div>
                    <div className="mt-0.5 text-soft">
                      Các yêu cầu nâng quyền mới từ ứng viên sẽ nổi lên tại đây.
                    </div>
                  </div>
                  <Chip tone="positive">Đã xử lý hết</Chip>
                </div>
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {stats.pendingRecruiters.slice(0, 3).map((u) => (
                  <li
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-2.5 rounded-[11px] border border-line bg-card px-3 py-2.5 shadow-2xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-semibold text-ink">{u.name}</div>
                      <div className="truncate text-xs text-soft">{u.email}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button small onClick={() => handleRequest(u.id, true)} loading={busyId === u.id}>
                        Duyệt
                      </Button>
                      <Button
                        variant="secondary"
                        small
                        onClick={() => handleRequest(u.id, false)}
                        disabled={busyId === u.id}
                      >
                        Từ chối
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-line pt-2.5 text-xs text-soft">
            <span>Quản lý khóa tài khoản & đặt lại mật khẩu</span>
            <Link href="/admin/users" className="font-semibold text-accent hover:underline">
              Mở sổ người dùng →
            </Link>
          </div>
        </div>
      </section>

      {/* ==================== BOTTOM SPLIT: RECENT JOBS & LIVE AUDIT STREAM ==================== */}
      <section className="mt-6 grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        {/* Recent Jobs */}
        <div className="bento-float p-5 sm:p-5.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-ink">Vị trí tuyển dụng gần đây</h2>
              <p className="mt-0.5 text-xs text-soft">Bấm vào vị trí để xem bảng xếp hạng ứng viên chi tiết</p>
            </div>
            <Link href="/admin/jobs" className="text-xs font-semibold text-accent hover:underline">
              Quản lý tất cả ({jobs.length}) →
            </Link>
          </div>

          <div className="mt-4">
            {recentJobs.length === 0 ? (
              <EmptyState
                title="Chưa có vị trí tuyển dụng nào"
                action={
                  <ButtonLink href="/jobs/new" small>
                    + Tạo vị trí đầu tiên
                  </ButtonLink>
                }
              />
            ) : (
              <ul className="divide-y divide-line">
                {recentJobs.map((j) => {
                  const owner = j.owner_id ? userById.get(j.owner_id) : undefined;
                  return (
                    <li
                      key={j.id}
                      className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/jobs/${j.id}`}
                          className="block truncate text-[13.5px] font-semibold text-ink transition-colors hover:text-accent"
                        >
                          {j.title}
                        </Link>
                        <div className="mt-0.5 truncate text-xs text-soft">
                          {owner ? `${owner.name} (${owner.email})` : "Không rõ người tạo"} ·{" "}
                          <span className="tabular-nums">{formatDate(j.created_at)}</span>
                        </div>
                      </div>
                      <Chip
                        tone={j.candidate_count > 0 ? "accent" : "default"}
                        className="shrink-0 font-mono tabular-nums"
                      >
                        {j.candidate_count} CV
                      </Chip>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Live Audit Stream */}
        <div className="bento-float p-5 sm:p-5.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-ink">
                Nhật ký sàng lọc & Quản trị gần nhất
              </h2>
              <p className="mt-0.5 text-xs text-soft">
                Đồng bộ thời gian thực mọi thao tác nhạy cảm trên hệ thống
              </p>
            </div>
            <Link href="/admin/audit" className="text-xs font-semibold text-accent hover:underline">
              Xem nhật ký →
            </Link>
          </div>

          <div className="mt-4">
            {logs.length === 0 ? (
              <EmptyState title="Chưa ghi nhận sự kiện quản trị nào" />
            ) : (
              <ul className="divide-y divide-line">
                {logs.slice(0, 6).map((entry) => {
                  const meta = AUDIT_ACTION_META[entry.action] ?? {
                    label: entry.action,
                    tone: "default" as const,
                  };
                  return (
                    <li
                      key={entry.id}
                      className="flex items-start justify-between gap-3 py-2.75 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Chip tone={meta.tone}>{meta.label}</Chip>
                          {entry.target_label && (
                            <span className="truncate text-xs font-semibold text-ink">
                              {entry.target_label}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 truncate text-xs text-soft">
                          {entry.detail || entry.actor_email}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted">
                        {formatShortTime(entry.created_at)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function AdminOverviewSkeleton() {
  return (
    <div className="mx-auto max-w-6xl" role="status" aria-label="Đang tải dữ liệu quản trị…">
      <Skeleton className="h-6 w-48 rounded-full" />
      <Skeleton className="mt-2.5 h-8 w-72" />
      <Skeleton className="mt-2 h-4 w-96 max-w-full" />
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-[1.42fr_1fr]">
        <Skeleton className="h-52 rounded-[16px]" />
        <Skeleton className="h-52 rounded-[16px]" />
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-64 rounded-[16px]" />
        <Skeleton className="h-64 rounded-[16px]" />
      </div>
    </div>
  );
}
