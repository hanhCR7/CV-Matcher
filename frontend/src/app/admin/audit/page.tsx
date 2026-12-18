"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { listAuditLogs } from "@/lib/admin";
import { errorMessage } from "@/lib/jobs";
import type { AuditLog } from "@/lib/types";
import { Alert, Button, SearchInput, SelectField, Skeleton } from "@/components/ui";
import { Chip, EmptyState } from "@/components/jobs/bits";

const ACTION_META: Record<
  string,
  { label: string; tone: "default" | "accent" | "info" | "amber" | "danger" }
> = {
  "admin.setup": { label: "Thiết lập admin", tone: "info" },
  "user.create": { label: "Tạo tài khoản", tone: "accent" },
  "user.request_recruiter": { label: "Xin quyền NTD", tone: "amber" },
  "user.approve_recruiter": { label: "Duyệt quyền NTD", tone: "accent" },
  "user.reject_recruiter": { label: "Từ chối quyền NTD", tone: "amber" },
  "user.role_change": { label: "Đổi vai trò", tone: "info" },
  "user.lock": { label: "Khóa tài khoản", tone: "danger" },
  "user.unlock": { label: "Mở khóa tài khoản", tone: "accent" },
  "user.password_reset": { label: "Admin đặt lại MK", tone: "amber" },
  "user.password_reset_self": { label: "Đặt lại MK qua email", tone: "info" },
  "user.verify_email": { label: "Xác minh email", tone: "accent" },
  "user.verify_email_admin": { label: "Admin xác minh email", tone: "info" },
  "user.google_link": { label: "Gắn Google", tone: "info" },
  "user.google_auto_link": { label: "Tự gắn Google", tone: "info" },
  "candidate.status_change": { label: "Cập nhật trạng thái CV", tone: "info" },
  "candidate.auto_triage": { label: "Sàng lọc nhanh theo AI", tone: "accent" },
  "candidate.interview_guide": { label: "Sinh câu hỏi phỏng vấn", tone: "info" },
  "job.weights_change": { label: "Đổi tỷ lệ chấm điểm", tone: "info" },
  "job.delete": { label: "Xóa vị trí", tone: "danger" },
};

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
}

export default function AdminAuditPage() {
  const [logs, setLogs] = useState<AuditLog[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [actionFilter, setActionFilter] = useState("all");

  const load = useCallback(async (isRefresh = false) => {
    setError("");
    if (isRefresh) setRefreshing(true);
    try {
      setLogs(await listAuditLogs({ limit: 300 }));
    } catch (err) {
      setError(errorMessage(err));
      setLogs((prev) => prev ?? []);
    } finally {
      if (isRefresh) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    listAuditLogs({ limit: 300 })
      .then((data) => {
        if (active) setLogs(data);
      })
      .catch((err) => {
        if (!active) return;
        setError(errorMessage(err));
        setLogs([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const actionOptions = useMemo(() => {
    const seen = new Set((logs ?? []).map((l) => l.action));
    return Array.from(seen).sort();
  }, [logs]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (logs ?? []).filter((l) => {
      if (actionFilter !== "all" && l.action !== actionFilter) return false;
      if (!q) return true;
      const label = ACTION_META[l.action]?.label ?? l.action;
      return [l.actor_email, l.target_label, l.detail, l.action, label]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [logs, query, actionFilter]);

  const hasFilters = query.trim().length > 0 || actionFilter !== "all";

  return (
    <div data-testid="admin-audit-page" className="mx-auto max-w-6xl animate-fade-up">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2">
            <h1 className="font-display text-2xl font-bold tracking-tight sm:text-[28px]">Nhật ký hoạt động</h1>
            {logs !== null && (
              <span className="rounded-full border border-line bg-subtle px-2.5 py-0.5 text-xs font-semibold tabular-nums text-soft">
                {logs.length} sự kiện
              </span>
            )}
          </div>
          <p className="mt-1.5 text-sm text-soft">
            Truy vết các thao tác phân quyền, khóa/mở tài khoản và quản trị hệ thống gần nhất.
          </p>
        </div>
        <Button variant="secondary" small onClick={() => load(true)} loading={refreshing}>
          Làm mới
        </Button>
      </div>

      <div className="overlay-glass sticky top-[54px] z-20 mt-6 flex flex-col gap-2.5 rounded-[14px] border p-2.5 sm:flex-row sm:flex-wrap sm:items-center md:top-3">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Tìm theo người thực hiện, đối tượng, chi tiết…"
          ariaLabel="Tìm nhật ký"
          className="min-w-0 flex-1"
        />
        <SelectField
          className="w-full sm:w-56"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          aria-label="Lọc hành động"
        >
          <option value="all">Tất cả hành động</option>
          {actionOptions.map((act) => (
            <option key={act} value={act}>
              {ACTION_META[act]?.label ?? act}
            </option>
          ))}
        </SelectField>
      </div>

      {error && (
        <div className="mt-4">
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
      )}

      <div className="mt-4">
        {logs === null ? (
          <div className="bento-float space-y-3.5 p-4" role="status" aria-label="Đang tải nhật ký hoạt động…">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-4">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-4 w-44" />
                <Skeleton className="h-6 w-28 rounded-full" />
                <Skeleton className="h-4 flex-1" />
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            title="Chưa có sự kiện nào khớp bộ lọc"
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  small
                  onClick={() => {
                    setQuery("");
                    setActionFilter("all");
                  }}
                >
                  Đặt lại bộ lọc
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="bento-float overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead className="border-b border-line bg-subtle/60 text-xs font-semibold text-soft">
                <tr>
                  <th className="px-4 py-3">Thời gian</th>
                  <th className="px-4 py-3">Người thực hiện</th>
                  <th className="px-4 py-3">Hành động</th>
                  <th className="px-4 py-3">Đối tượng</th>
                  <th className="px-4 py-3">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visible.map((entry) => {
                  const meta = ACTION_META[entry.action] ?? { label: entry.action, tone: "default" as const };
                  return (
                    <tr key={entry.id} className="transition-colors hover:bg-subtle/35">
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs tabular-nums text-soft">
                        {formatDateTime(entry.created_at)}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-ink">{entry.actor_email}</td>
                      <td className="px-4 py-3.5">
                        <Chip tone={meta.tone}>{meta.label}</Chip>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium text-ink">{entry.target_label || "—"}</td>
                      <td className="px-4 py-3.5 text-xs text-soft">{entry.detail || "—"}</td>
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
