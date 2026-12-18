"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { listUsers } from "@/lib/admin";
import { deleteJob, errorMessage, formatDate, listJobs } from "@/lib/jobs";
import type { Job, User } from "@/lib/types";
import { Alert, Button, ButtonLink, SearchInput, Skeleton } from "@/components/ui";
import { Chip, EmptyState } from "@/components/jobs/bits";

export default function AdminJobsPage() {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    setError("");
    if (isRefresh) setRefreshing(true);
    try {
      const [j, u] = await Promise.all([listJobs(), listUsers()]);
      setJobs(j);
      setUsers(u);
    } catch (err) {
      setError(errorMessage(err));
      setJobs((prev) => prev ?? []);
    } finally {
      if (isRefresh) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([listJobs(), listUsers()])
      .then(([j, u]) => {
        if (!active) return;
        setJobs(j);
        setUsers(u);
      })
      .catch((err) => {
        if (!active) return;
        setError(errorMessage(err));
        setJobs([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const userById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (jobs ?? []).filter((j) => {
      if (!q) return true;
      const owner = j.owner_id ? userById.get(j.owner_id) : undefined;
      return [
        j.title,
        j.parsed.location,
        j.parsed.seniority_level,
        ...j.parsed.required_skills,
        owner?.name ?? "",
        owner?.email ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [jobs, query, userById]);

  async function onDelete(job: Job) {
    setBusyId(job.id);
    setError("");
    try {
      await deleteJob(job.id);
      setJobs((prev) => (prev ? prev.filter((j) => j.id !== job.id) : prev));
      setConfirmDeleteId(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div data-testid="admin-jobs-page" className="mx-auto max-w-6xl animate-fade-up">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2">
            <h1 className="font-display text-2xl font-bold tracking-tight sm:text-[28px]">
              Tất cả vị trí tuyển dụng
            </h1>
            {jobs !== null && (
              <span className="rounded-full border border-line bg-subtle px-2.5 py-0.5 text-xs font-semibold tabular-nums text-soft">
                {jobs.length}
              </span>
            )}
          </div>
          <p className="mt-1.5 text-sm text-soft">Quản lý toàn bộ vị trí JD đã đăng trong hệ thống.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" small onClick={() => load(true)} loading={refreshing}>
            Làm mới
          </Button>
          <ButtonLink href="/jobs/new" small>
            + Tạo vị trí mới
          </ButtonLink>
        </div>
      </div>

      <div className="overlay-glass sticky top-[54px] z-20 mt-6 rounded-[14px] border p-2.5 md:top-3">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Tìm theo tên vị trí, kỹ năng, địa điểm, người tạo…"
          ariaLabel="Tìm vị trí"
          className="max-w-xl"
        />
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
        {jobs === null ? (
          <div className="bento-float space-y-3.5 p-4" role="status" aria-label="Đang tải danh sách vị trí…">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-4">
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-56" />
                  <Skeleton className="h-3 w-36" />
                </div>
                <Skeleton className="h-6 w-20 rounded-[6px]" />
                <Skeleton className="h-7 w-24 rounded-[8px]" />
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            title={query.trim() ? "Không tìm thấy vị trí khớp từ khóa" : "Chưa có vị trí tuyển dụng nào"}
            action={
              query.trim() ? (
                <Button variant="secondary" small onClick={() => setQuery("")}>
                  Xóa từ khóa
                </Button>
              ) : (
                <ButtonLink href="/jobs/new" small>
                  + Tạo vị trí đầu tiên
                </ButtonLink>
              )
            }
          />
        ) : (
          <div className="bento-float overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead className="border-b border-line bg-subtle/60 text-xs font-semibold text-soft">
                <tr>
                  <th className="px-4 py-3">Vị trí</th>
                  <th className="px-4 py-3">Người tạo</th>
                  <th className="px-4 py-3">Ứng viên</th>
                  <th className="px-4 py-3">Ngày tạo</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visible.map((j) => {
                  const owner = j.owner_id ? userById.get(j.owner_id) : undefined;
                  const busy = busyId === j.id;
                  const askingDelete = confirmDeleteId === j.id;
                  return (
                    <tr key={j.id} className="transition-colors hover:bg-subtle/35">
                      <td className="px-4 py-3.5">
                        <Link
                          href={`/jobs/${j.id}`}
                          className="font-semibold text-ink transition hover:text-accent"
                        >
                          {j.title}
                        </Link>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {j.parsed.seniority_level && <Chip tone="accent">{j.parsed.seniority_level}</Chip>}
                          {j.parsed.location && <Chip tone="amber">{j.parsed.location}</Chip>}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        {owner ? (
                          <div>
                            <div className="font-medium text-ink">{owner.name}</div>
                            <div className="text-xs text-soft">{owner.email}</div>
                          </div>
                        ) : (
                          <span className="text-xs text-soft">Không rõ</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <Chip tone="info" className="font-mono tabular-nums">
                          {j.candidate_count} CV
                        </Chip>
                      </td>
                      <td className="px-4 py-3.5 text-xs tabular-nums text-soft">{formatDate(j.created_at)}</td>
                      <td className="px-4 py-3.5">
                        {askingDelete ? (
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <span className="mr-1 text-xs font-medium text-danger">
                              Xóa cùng {j.candidate_count} CV?
                            </span>
                            <Button
                              variant="secondary"
                              small
                              disabled={busy}
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Hủy
                            </Button>
                            <Button variant="danger" small loading={busy} onClick={() => onDelete(j)}>
                              Xác nhận xóa
                            </Button>
                          </div>
                        ) : (
                          <div className="flex justify-end gap-2">
                            <ButtonLink href={`/jobs/${j.id}`} variant="secondary" small>
                              Xem
                            </ButtonLink>
                            <Button
                              variant="danger"
                              small
                              disabled={busy}
                              onClick={() => setConfirmDeleteId(j.id)}
                            >
                              Xóa
                            </Button>
                          </div>
                        )}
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
