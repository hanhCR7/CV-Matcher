"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { canCreateJob, canModifyJob, useAuth } from "@/lib/auth";
import { errorMessage, listCandidates, listJobs } from "@/lib/jobs";
import type { Candidate, CandidateStatus, Job } from "@/lib/types";
import { Alert, Button, ButtonLink, SearchInput } from "@/components/ui";
import { EmptyState } from "@/components/jobs/bits";
import {
  computeJobPulse,
  JobsHeroBento,
  normalizeJobSkill,
  ScarceSkillsRadar,
  type DashboardStats,
  type JobPulse,
} from "@/components/jobs/JobsDashboardBento";
import { JobGridSkeleton, LedgerSplitView, SmartJobCard } from "@/components/jobs/JobListingViews";

type Scope = "all" | "mine" | "needs_triage";
type ViewMode = "spatial" | "ledger";

export default function JobsPage() {
  const { user } = useAuth();
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [pulseMap, setPulseMap] = useState<Record<string, JobPulse>>({});
  const [pulseLoading, setPulseLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>("all");
  const [stageLens, setStageLens] = useState<CandidateStatus | "all">("all");
  const [viewMode, setViewMode] = useState<ViewMode>("spatial");
  const [inspectedJobId, setInspectedJobId] = useState<string | null>(null);

  const writer = canCreateJob(user);

  const load = useCallback(
    async (isRefresh = false) => {
      setError("");
      if (isRefresh) setRefreshing(true);
      try {
        const jobList = await listJobs();
        setJobs(jobList);

        const managedWithCvs = jobList.filter(
          (j) => j.candidate_count > 0 && canModifyJob(user, j),
        );
        if (managedWithCvs.length > 0) {
          setPulseLoading(true);
          const pairs = await Promise.all(
            managedWithCvs.map(async (j) => {
              try {
                const cands = await listCandidates(j.id);
                return [j.id, computeJobPulse(j, cands)] as const;
              } catch {
                return null;
              }
            }),
          );
          const nextMap: Record<string, JobPulse> = {};
          for (const item of pairs) {
            if (item) nextMap[item[0]] = item[1];
          }
          setPulseMap(nextMap);
          setPulseLoading(false);
        } else {
          setPulseMap({});
        }
      } catch (err) {
        setError(errorMessage(err));
        setPulseLoading(false);
      } finally {
        if (isRefresh) setRefreshing(false);
      }
    },
    [user],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- tải dữ liệu lần đầu
    load(false);
  }, [load]);

  const dashboardStats = useMemo<DashboardStats>(() => {
    const allJobs = jobs ?? [];
    const managedJobs = allJobs.filter((j) => canModifyJob(user, j));
    const pulses = managedJobs.map((j) => ({ job: j, pulse: pulseMap[j.id] })).filter((x) => !!x.pulse);

    const byStatus: Record<CandidateStatus, number> = {
      new: 0,
      shortlisted: 0,
      interview: 0,
      hired: 0,
      rejected: 0,
    };
    let managedCandidates = 0;
    let weightedScoreSum = 0;
    let scoredCount = 0;
    let topRecentCandidate: { job: Job; candidate: Candidate } | null = null;
    const jobsWithNew: { job: Job; newCount: number }[] = [];
    const skillGapMap = new Map<string, { skill: string; missing: number; total: number }>();

    for (const { job, pulse } of pulses) {
      if (!pulse) continue;
      managedCandidates += pulse.total;
      for (const st of Object.keys(byStatus) as CandidateStatus[]) {
        byStatus[st] += pulse.byStatus[st];
      }
      if (pulse.avgScore !== null) {
        weightedScoreSum += pulse.avgScore * pulse.total;
        scoredCount += pulse.total;
      }
      if (pulse.byStatus.new > 0) {
        jobsWithNew.push({ job, newCount: pulse.byStatus.new });
      }
      for (const c of pulse.candidates) {
        if (
          !topRecentCandidate ||
          c.match.final_score > topRecentCandidate.candidate.match.final_score
        ) {
          topRecentCandidate = { job, candidate: c };
        }
      }
      if (pulse.total > 0) {
        for (const req of job.parsed.required_skills) {
          const norm = normalizeJobSkill(req);
          let miss = 0;
          for (const c of pulse.candidates) {
            const matched = c.match.matched_skills.some((ms) => normalizeJobSkill(ms) === norm);
            if (!matched) miss += 1;
          }
          if (miss > 0) {
            const prev = skillGapMap.get(norm);
            if (prev) {
              prev.missing += miss;
              prev.total += pulse.total;
            } else {
              skillGapMap.set(norm, { skill: req, missing: miss, total: pulse.total });
            }
          }
        }
      }
    }

    jobsWithNew.sort((a, b) => b.newCount - a.newCount);
    const scarceSkills = Array.from(skillGapMap.values())
      .sort((a, b) => b.missing / b.total - a.missing / a.total || b.missing - a.missing)
      .slice(0, 4);

    const totalSystemCvs = allJobs.reduce((acc, j) => acc + j.candidate_count, 0);

    return {
      totalJobs: allJobs.length,
      managedJobsCount: managedJobs.length,
      totalSystemCvs,
      managedCandidates,
      byStatus,
      avgScore: scoredCount > 0 ? weightedScoreSum / scoredCount : null,
      topRecentCandidate,
      jobsWithNew,
      scarceSkills,
    };
  }, [jobs, pulseMap, user]);

  const mineCount = useMemo(
    () => (jobs ?? []).filter((j) => j.owner_id === user?.id).length,
    [jobs, user?.id],
  );
  const needsTriageJobCount = dashboardStats.jobsWithNew.length;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (jobs ?? []).filter((j) => {
      if (scope === "mine" && j.owner_id !== user?.id) return false;
      if (scope === "needs_triage") {
        const p = pulseMap[j.id];
        if (!p || p.byStatus.new === 0) return false;
      }
      if (stageLens !== "all") {
        const p = pulseMap[j.id];
        if (!p || p.byStatus[stageLens] === 0) return false;
      }
      if (!q) return true;
      const p = j.parsed;
      return [j.title, p.location, p.seniority_level, ...p.required_skills, ...p.preferred_skills]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });

    if (writer) {
      list.sort((a, b) => {
        const aNew = pulseMap[a.id]?.byStatus.new ?? 0;
        const bNew = pulseMap[b.id]?.byStatus.new ?? 0;
        if (aNew !== bNew) return bNew - aNew;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
    }
    return list;
  }, [jobs, query, scope, stageLens, user?.id, pulseMap, writer]);

  const inspectedJob = useMemo(() => {
    if (!visible.length) return null;
    if (inspectedJobId) {
      const found = visible.find((j) => j.id === inspectedJobId);
      if (found) return found;
    }
    return visible.find((j) => canModifyJob(user, j)) ?? visible[0];
  }, [visible, inspectedJobId, user]);

  const hasFilters = query.trim().length > 0 || scope !== "all" || stageLens !== "all";

  function resetFilters() {
    setQuery("");
    setScope("all");
    setStageLens("all");
  }

  return (
    <div data-testid="jobs-page" className="mx-auto max-w-6xl animate-fade-up">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          {writer && (
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent-soft px-3 py-0.75 text-xs font-semibold text-accent">
              <span className="h-1.75 w-1.75 rounded-full bg-positive ring-3 ring-positive/20" aria-hidden="true" />
              <span>Bàn điều hành tuyển dụng · Đối chiếu AI</span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-[27px]">
              {writer ? "Trung tâm điều phối JD & Sàng lọc ứng viên" : "Vị trí tuyển dụng đang mở"}
            </h1>
            {jobs !== null && (
              <span className="rounded-full border border-line bg-subtle px-2.5 py-0.5 text-xs font-semibold tabular-nums text-soft">
                {jobs.length} vị trí
              </span>
            )}
          </div>
          <p className="mt-1.5 text-sm text-soft">
            {writer
              ? "Theo dõi phễu chuyển đổi toàn cục, phát hiện lỗ hổng kỹ năng khan hiếm và sàng lọc ngay các hồ sơ mới nộp."
              : "Chọn một vị trí để nộp CV ứng tuyển và xem AI phân tích mức độ phù hợp kỹ năng ngay lập tức."}
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Button
            variant="secondary"
            onClick={() => load(true)}
            loading={refreshing}
            className="flex-1 sm:flex-none"
          >
            {!refreshing && (
              <svg className="h-4 w-4 text-soft" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                <path d="M3 3v5h5" />
                <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                <path d="M16 16h5v5" />
              </svg>
            )}
            <span>Làm mới</span>
          </Button>
          {writer && (
            <ButtonLink href="/jobs/new" className="flex-1 sm:flex-none">
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 5v14" />
                <path d="M5 12h14" />
              </svg>
              <span>Tạo vị trí mới</span>
            </ButtonLink>
          )}
        </div>
      </div>

      {user?.role === "viewer" && (
        <div className="mt-5">
          <Alert kind="info" className="mb-0">
            Bạn đang dùng tài khoản <b>Ứng viên</b>: chọn vị trí bất kỳ bên dưới để nộp CV ứng tuyển và nhận phân tích độ phù hợp ngay lập tức. Nếu bạn là HR cần đăng tuyển, hãy nhấn <b>Xin quyền nhà tuyển dụng</b> ở khung tài khoản.
          </Alert>
        </div>
      )}

      {writer && jobs !== null && jobs.length > 0 && (
        <JobsHeroBento
          stats={dashboardStats}
          userRole={user?.role}
          mineCount={mineCount}
          pulseLoading={pulseLoading}
          stageLens={stageLens}
          onToggleNeedsTriage={() => setScope((s) => (s === "needs_triage" ? "all" : "needs_triage"))}
          onChangeStageLens={setStageLens}
        />
      )}

      {/* Sticky Glass Filter & View Mode Switcher */}
      <div className="overlay-glass sticky top-[54px] z-20 mt-6 flex flex-col gap-2.5 rounded-[14px] border p-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between md:top-3">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Tìm theo tên vị trí, kỹ năng bắt buộc (Python, FastAPI, RAG…), địa điểm…"
          ariaLabel="Tìm vị trí"
          className="min-w-0 flex-1"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
          {writer && (
            <div
              role="group"
              aria-label="Phạm vi vị trí"
              className="inline-flex rounded-[10px] border border-line bg-subtle p-0.75 text-xs"
            >
              <button
                type="button"
                onClick={() => setScope("all")}
                className={`cursor-pointer rounded-[7px] px-2.5 py-1.25 font-semibold transition-colors ${
                  scope === "all" ? "bg-card text-ink shadow-2xs" : "text-soft hover:text-ink"
                }`}
              >
                Tất cả ({(jobs ?? []).length})
              </button>
              {user?.role === "recruiter" && (
                <button
                  type="button"
                  onClick={() => setScope("mine")}
                  className={`cursor-pointer rounded-[7px] px-2.5 py-1.25 font-semibold transition-colors ${
                    scope === "mine" ? "bg-card text-ink shadow-2xs" : "text-soft hover:text-ink"
                  }`}
                >
                  Của tôi ({mineCount})
                </button>
              )}
              <button
                type="button"
                onClick={() => setScope("needs_triage")}
                className={`cursor-pointer rounded-[7px] px-2.5 py-1.25 font-semibold transition-colors ${
                  scope === "needs_triage"
                    ? "bg-card text-amber shadow-2xs"
                    : "text-soft hover:text-ink"
                }`}
              >
                Có CV mới ({needsTriageJobCount})
              </button>
            </div>
          )}

          {writer && (jobs ?? []).length > 0 && (
            <div
              role="group"
              aria-label="Chế độ hiển thị"
              className="inline-flex rounded-[10px] border border-line bg-subtle p-0.75 text-xs"
            >
              <button
                type="button"
                onClick={() => setViewMode("spatial")}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] px-2.5 py-1.25 font-semibold transition-colors ${
                  viewMode === "spatial" ? "bg-card text-ink shadow-2xs" : "text-soft hover:text-ink"
                }`}
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect width="7" height="7" x="3" y="3" rx="1" />
                  <rect width="7" height="7" x="14" y="3" rx="1" />
                  <rect width="7" height="7" x="14" y="14" rx="1" />
                  <rect width="7" height="7" x="3" y="14" rx="1" />
                </svg>
                <span>Thẻ không gian</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("ledger")}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] px-2.5 py-1.25 font-semibold transition-colors ${
                  viewMode === "ledger" ? "bg-card text-ink shadow-2xs" : "text-soft hover:text-ink"
                }`}
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="8" x2="21" y1="6" y2="6" />
                  <line x1="8" x2="21" y1="12" y2="12" />
                  <line x1="8" x2="21" y1="18" y2="18" />
                  <line x1="3" x2="3.01" y1="6" y2="6" />
                  <line x1="3" x2="3.01" y1="12" y2="12" />
                  <line x1="3" x2="3.01" y1="18" y2="18" />
                </svg>
                <span>Bảng sổ cái</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="mt-5">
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

        {jobs === null && !error ? (
          <JobGridSkeleton />
        ) : jobs === null && error ? (
          <EmptyState
            title="Không tải được danh sách vị trí"
            icon={
              <svg className="h-6 w-6 text-danger" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            }
            action={
              <Button variant="secondary" onClick={() => load(true)} loading={refreshing}>
                Tải lại trang
              </Button>
            }
          >
            Vui lòng kiểm tra kết nối tới máy chủ backend và thử lại.
          </EmptyState>
        ) : (jobs ?? []).length === 0 ? (
          <EmptyState
            title="Chưa có vị trí tuyển dụng nào"
            icon={
              <svg className="h-6 w-6 text-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <rect width="20" height="14" x="2" y="7" rx="2" ry="2" />
                <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
              </svg>
            }
            action={writer ? <ButtonLink href="/jobs/new">+ Tạo vị trí đầu tiên</ButtonLink> : undefined}
          >
            {writer
              ? "Bắt đầu bằng cách dán nội dung JD hoặc tải file JD lên để AI trích xuất yêu cầu tuyển dụng."
              : "Khi nhà tuyển dụng đăng các vị trí mới, danh sách sẽ xuất hiện tại đây."}
          </EmptyState>
        ) : visible.length === 0 ? (
          <EmptyState
            title="Không tìm thấy vị trí phù hợp"
            icon={
              <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
            }
            action={
              hasFilters ? (
                <Button variant="secondary" small onClick={resetFilters}>
                  Xóa bộ lọc
                </Button>
              ) : undefined
            }
          >
            Thử tìm với từ khóa khác hoặc chuyển phạm vi lọc sang &ldquo;Tất cả&rdquo;.
          </EmptyState>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-soft">
              <span className="font-semibold text-ink">
                {writer
                  ? "Danh sách vị trí & sức khỏe nguồn ứng viên"
                  : "Các vị trí đang nhận hồ sơ ứng tuyển"}
                {hasFilters && (
                  <span className="ml-2 font-normal text-soft">
                    (Tìm thấy <b className="tabular-nums text-ink">{visible.length}</b> / {(jobs ?? []).length})
                  </span>
                )}
              </span>
              {hasFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="cursor-pointer font-semibold text-accent hover:underline"
                >
                  Đặt lại bộ lọc
                </button>
              ) : (
                writer && <span>Sắp xếp: Ưu tiên vị trí có CV mới chờ duyệt</span>
              )}
            </div>

            {viewMode === "spatial" || !writer ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="job-grid">
                {visible.map((job, idx) => (
                  <SmartJobCard
                    key={job.id}
                    job={job}
                    mine={job.owner_id === user?.id}
                    managed={canModifyJob(user, job)}
                    pulse={pulseMap[job.id]}
                    index={idx}
                  />
                ))}
              </div>
            ) : (
              <LedgerSplitView
                jobs={visible}
                pulseMap={pulseMap}
                userId={user?.id ?? null}
                isAdmin={user?.role === "admin"}
                inspectedJob={inspectedJob}
                onInspect={(id) => setInspectedJobId(id)}
              />
            )}

            {writer && (
              <ScarceSkillsRadar
                scarceSkills={dashboardStats.scarceSkills}
                onSelectSkill={setQuery}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
