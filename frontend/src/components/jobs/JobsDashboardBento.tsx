"use client";

import Link from "next/link";
import { CANDIDATE_STATUS_LABEL } from "@/lib/jobs";
import type { Candidate, CandidateStatus, Job, Role } from "@/lib/types";
import { Skeleton } from "@/components/ui";
import { Chip } from "./bits";

export interface JobPulse {
  candidates: Candidate[];
  total: number;
  byStatus: Record<CandidateStatus, number>;
  topScore: number | null;
  avgScore: number | null;
  topCandidate: Candidate | null;
  scarceSkill: { skill: string; missing: number; total: number } | null;
}

export interface ScarceSkillStat {
  skill: string;
  missing: number;
  total: number;
}

export interface DashboardStats {
  totalJobs: number;
  managedJobsCount: number;
  totalSystemCvs: number;
  managedCandidates: number;
  byStatus: Record<CandidateStatus, number>;
  avgScore: number | null;
  topRecentCandidate: { job: Job; candidate: Candidate } | null;
  jobsWithNew: { job: Job; newCount: number }[];
  scarceSkills: ScarceSkillStat[];
}

export function normalizeJobSkill(s: string): string {
  return s.trim().toLowerCase();
}

export function computeJobPulse(job: Job, candidates: Candidate[]): JobPulse {
  const byStatus: Record<CandidateStatus, number> = {
    new: 0,
    shortlisted: 0,
    interview: 0,
    hired: 0,
    rejected: 0,
  };
  let sumScore = 0;
  let topCandidate: Candidate | null = null;

  for (const c of candidates) {
    const st: CandidateStatus = c.status ?? "new";
    byStatus[st] = (byStatus[st] ?? 0) + 1;
    sumScore += c.match.final_score;
    if (!topCandidate || c.match.final_score > topCandidate.match.final_score) {
      topCandidate = c;
    }
  }

  let scarceSkill: { skill: string; missing: number; total: number } | null = null;
  if (candidates.length > 0 && job.parsed.required_skills.length > 0) {
    for (const reqSkill of job.parsed.required_skills) {
      const norm = normalizeJobSkill(reqSkill);
      let missing = 0;
      for (const c of candidates) {
        const hasMatch = c.match.matched_skills.some((ms) => normalizeJobSkill(ms) === norm);
        if (!hasMatch) missing += 1;
      }
      if (missing > 0 && (!scarceSkill || missing > scarceSkill.missing)) {
        scarceSkill = { skill: reqSkill, missing, total: candidates.length };
      }
    }
  }

  return {
    candidates,
    total: candidates.length,
    byStatus,
    topScore: topCandidate ? Math.round(topCandidate.match.final_score) : null,
    avgScore: candidates.length > 0 ? sumScore / candidates.length : null,
    topCandidate,
    scarceSkill,
  };
}

export function PipelineBar({
  total,
  byStatus,
  loading = false,
  compact = false,
}: {
  total: number;
  byStatus: Record<CandidateStatus, number>;
  loading?: boolean;
  compact?: boolean;
}) {
  const heightClass = compact ? "h-1.5" : "h-2.5";
  if (loading && total === 0) {
    return <Skeleton className={`${heightClass} w-full rounded-full`} />;
  }
  if (total <= 0) {
    return <div className={`${heightClass} w-full rounded-full bg-subtle`} aria-hidden="true" />;
  }
  const pct = (n: number) => `${Math.max(0, (n / total) * 100).toFixed(1)}%`;

  return (
    <div
      className={`flex ${heightClass} w-full gap-0.5 overflow-hidden rounded-full bg-subtle`}
      aria-hidden="true"
    >
      {byStatus.new > 0 && <div className="bg-slate-500 transition-all duration-500" style={{ width: pct(byStatus.new) }} />}
      {byStatus.shortlisted > 0 && (
        <div className="bg-accent transition-all duration-500" style={{ width: pct(byStatus.shortlisted) }} />
      )}
      {byStatus.interview > 0 && (
        <div className="bg-amber transition-all duration-500" style={{ width: pct(byStatus.interview) }} />
      )}
      {byStatus.hired > 0 && (
        <div className="bg-positive transition-all duration-500" style={{ width: pct(byStatus.hired) }} />
      )}
      {byStatus.rejected > 0 && (
        <div className="bg-danger/75 transition-all duration-500" style={{ width: pct(byStatus.rejected) }} />
      )}
    </div>
  );
}

export function JobsHeroBento({
  stats,
  userRole,
  mineCount,
  pulseLoading,
  stageLens,
  onToggleNeedsTriage,
  onChangeStageLens,
}: {
  stats: DashboardStats;
  userRole?: Role;
  mineCount: number;
  pulseLoading: boolean;
  stageLens: CandidateStatus | "all";
  onToggleNeedsTriage: () => void;
  onChangeStageLens: (next: CandidateStatus | "all") => void;
}) {
  const needsTriageJobCount = stats.jobsWithNew.length;
  const activePipelineCount =
    stats.byStatus.shortlisted + stats.byStatus.interview + stats.byStatus.hired;

  return (
    <section
      aria-label="Tổng quan phễu tuyển dụng và hàng đợi ưu tiên"
      className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-[1.42fr_1fr]"
    >
      {/* Left Bento: Bức tranh toàn cảnh phễu tuyển dụng */}
      <div className="bento-float p-5 sm:p-5.5">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div>
            <h2 className="font-display text-[15px] font-bold text-ink">
              Bức tranh toàn cảnh phễu tuyển dụng
            </h2>
            <p className="mt-0.5 text-xs text-soft">
              Tổng hợp trực tiếp từ{" "}
              <b className="tabular-nums text-ink">{stats.managedJobsCount}</b> vị trí bạn quản lý
            </p>
          </div>
          {stats.avgScore !== null ? (
            <Chip tone="positive" className="font-semibold tabular-nums">
              Điểm khớp TB: {stats.avgScore.toFixed(1)}/100
            </Chip>
          ) : (
            <Chip>Sẵn sàng nhận CV</Chip>
          )}
        </div>

        {/* 4 KPI Boxes */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-[12px] border border-line bg-subtle/45 px-3 py-2.5">
            <div className="text-[11.5px] font-semibold text-soft">Vị trí đang mở</div>
            <div className="mt-1 flex items-baseline justify-between gap-1.5">
              <span className="font-display text-2xl font-bold tabular-nums text-ink">
                {stats.totalJobs}
              </span>
              {userRole === "recruiter" && (
                <span className="rounded-[5px] bg-accent-soft px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums text-accent">
                  {mineCount} của bạn
                </span>
              )}
            </div>
          </div>

          <div className="rounded-[12px] border border-line bg-subtle/45 px-3 py-2.5">
            <div className="text-[11.5px] font-semibold text-soft">Tổng CV đã chấm</div>
            <div className="mt-1 flex items-baseline justify-between gap-1.5">
              <span className="font-display text-2xl font-bold tabular-nums text-ink">
                {stats.totalSystemCvs}
              </span>
              <span className="rounded-[5px] bg-positive-soft px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums text-positive">
                AI Hybrid
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleNeedsTriage}
            className={`cursor-pointer rounded-[12px] border px-3 py-2.5 text-left transition-colors ${
              stats.byStatus.new > 0
                ? "border-amber/35 bg-amber-soft hover:border-amber"
                : "border-line bg-subtle/45 hover:border-line-strong"
            }`}
          >
            <div
              className={`text-[11.5px] font-semibold ${
                stats.byStatus.new > 0 ? "text-amber" : "text-soft"
              }`}
            >
              CV mới chờ lọc
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-1.5">
              <span
                className={`font-display text-2xl font-bold tabular-nums ${
                  stats.byStatus.new > 0 ? "text-amber" : "text-ink"
                }`}
              >
                {stats.byStatus.new}
              </span>
              <span
                className={`rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-semibold ${
                  stats.byStatus.new > 0 ? "bg-amber/15 text-amber" : "bg-subtle text-soft"
                }`}
              >
                {stats.byStatus.new > 0 ? "Cần xử lý" : "Đã sạch"}
              </span>
            </div>
          </button>

          <div className="rounded-[12px] border border-line bg-subtle/45 px-3 py-2.5">
            <div className="text-[11.5px] font-semibold text-soft">Shortlist & PV</div>
            <div className="mt-1 flex items-baseline justify-between gap-1.5">
              <span className="font-display text-2xl font-bold tabular-nums text-positive">
                {activePipelineCount}
              </span>
              {stats.managedCandidates > 0 && (
                <span className="rounded-[5px] bg-positive-soft px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums text-positive">
                  {Math.round((activePipelineCount / stats.managedCandidates) * 100)}%
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Interactive Stacked Pipeline Bar */}
        <div className="mt-4 border-t border-line pt-3.5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-ink">
              Phân bổ trạng thái{" "}
              <span className="tabular-nums">{stats.managedCandidates}</span> hồ sơ quản lý
            </span>
            {stageLens !== "all" ? (
              <button
                type="button"
                onClick={() => onChangeStageLens("all")}
                className="cursor-pointer font-semibold text-accent hover:underline"
              >
                Đang lọc: {CANDIDATE_STATUS_LABEL[stageLens]} (Bỏ lọc)
              </button>
            ) : (
              <span className="text-[11.5px] text-soft">
                Bấm vào từng chặng để lọc vị trí tương ứng
              </span>
            )}
          </div>

          <PipelineBar
            total={stats.managedCandidates}
            byStatus={stats.byStatus}
            loading={pulseLoading}
          />

          <div className="mt-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs">
            {(
              [
                { key: "new", color: "bg-slate-500", label: "Mới nộp" },
                { key: "shortlisted", color: "bg-accent", label: "Shortlist" },
                { key: "interview", color: "bg-amber", label: "Phỏng vấn" },
                { key: "hired", color: "bg-positive", label: "Trúng tuyển" },
                { key: "rejected", color: "bg-danger/75", label: "Từ chối" },
              ] as const
            ).map((item) => {
              const active = stageLens === item.key;
              const count = stats.byStatus[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  disabled={count === 0 && !active}
                  onClick={() => onChangeStageLens(stageLens === item.key ? "all" : item.key)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] px-1.5 py-0.5 tabular-nums transition-colors disabled:cursor-default disabled:opacity-55 ${
                    active
                      ? "bg-accent-soft font-bold text-accent ring-1 ring-accent/30"
                      : "text-soft hover:bg-subtle hover:text-ink"
                  }`}
                >
                  <span className={`h-2 w-2 rounded-[2.5px] ${item.color}`} aria-hidden="true" />
                  <span>
                    {item.label} ({count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right Bento: Hàng đợi ưu tiên xếp lớp không gian 3D */}
      <div className="bento-float bento-triage-deck flex flex-col justify-between p-5 sm:p-5.5">
        <div>
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-[15px] font-bold text-ink">
                Hàng đợi ưu tiên & Ứng viên nổi bật
              </h2>
              <p className="mt-0.5 text-xs text-soft">
                Điểm nóng cần quyết định nhanh để không lỡ ứng viên tốt
              </p>
            </div>
            {needsTriageJobCount > 0 ? (
              <Chip tone="amber">{needsTriageJobCount} JD chờ lọc</Chip>
            ) : (
              <Chip tone="positive">Ổn định</Chip>
            )}
          </div>

          <div className="spatial-perspective relative my-3.5 flex h-21 items-center justify-center">
            <div
              aria-hidden="true"
              className="spatial-stack-back pointer-events-none absolute h-16 w-[90%] rounded-[12px] border border-line bg-card shadow-xs"
            />
            <div
              aria-hidden="true"
              className="spatial-stack-mid pointer-events-none absolute h-16 w-[95%] rounded-[12px] border border-line bg-card shadow-xs"
            />
            {stats.topRecentCandidate ? (
              <Link
                href={`/jobs/${stats.topRecentCandidate.job.id}`}
                className="spatial-stack-front overlay-glass relative z-10 flex w-full items-center justify-between gap-3 rounded-[12px] border border-accent/30 px-3.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="shrink-0 font-display text-lg font-bold tabular-nums text-positive">
                    {Math.round(stats.topRecentCandidate.candidate.match.final_score)}
                    <span className="text-[11px] font-normal text-muted">/100</span>
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-bold text-ink">
                      {stats.topRecentCandidate.candidate.parsed.full_name ||
                        stats.topRecentCandidate.candidate.filename}
                    </div>
                    <div className="truncate text-[11px] text-soft">
                      {stats.topRecentCandidate.job.title} · Đạt{" "}
                      {stats.topRecentCandidate.candidate.match.matched_skills.length}/
                      {stats.topRecentCandidate.candidate.match.matched_skills.length +
                        stats.topRecentCandidate.candidate.match.missing_required_skills.length}{" "}
                      bắt buộc
                    </div>
                  </div>
                </div>
                <Chip tone="positive" className="shrink-0">
                  Đỉnh điểm AI
                </Chip>
              </Link>
            ) : (
              <div className="spatial-stack-front overlay-glass relative z-10 flex w-full items-center justify-between gap-3 rounded-[12px] border px-3.5 py-3 text-xs text-soft">
                <span>
                  {pulseLoading
                    ? "Đang tổng hợp điểm AI của các hồ sơ ứng viên…"
                    : "Tải CV ứng viên vào một vị trí để AI xếp hạng hồ sơ dẫn đầu tại đây."}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {stats.jobsWithNew.slice(0, 2).map(({ job, newCount }) => (
            <Link
              key={job.id}
              href={`/jobs/${job.id}`}
              className="flex items-center justify-between gap-2.5 rounded-[10px] border border-line bg-card px-3 py-2 text-xs transition-colors hover:border-accent/40 hover:bg-subtle/40"
            >
              <div className="flex min-w-0 items-center gap-2">
                <Chip tone="accent" className="shrink-0 font-semibold">
                  Sàng lọc 1-Click
                </Chip>
                <span className="truncate font-semibold text-ink">
                  {job.title} có <b className="text-amber">{newCount} CV mới</b>
                </span>
              </div>
              <span className="shrink-0 font-semibold text-accent">Mở lọc →</span>
            </Link>
          ))}

          {stats.jobsWithNew.length === 0 && (
            <div className="flex items-center justify-between gap-2.5 rounded-[10px] border border-line bg-card px-3 py-2 text-xs text-soft">
              <span>Toàn bộ hồ sơ mới nộp trên các vị trí của bạn đã được phân loại.</span>
              <Link href="/jobs/new" className="shrink-0 font-semibold text-accent hover:underline">
                + Đăng JD
              </Link>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function ScarceSkillsRadar({
  scarceSkills,
  onSelectSkill,
}: {
  scarceSkills: ScarceSkillStat[];
  onSelectSkill: (skill: string) => void;
}) {
  if (!scarceSkills.length) return null;

  return (
    <section className="bento-float mt-6 p-5 sm:p-5.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-[15px] font-bold text-ink">
            Radar kỹ năng bắt buộc khan hiếm nhất trên các vị trí đang tuyển
          </h2>
          <p className="mt-0.5 text-xs text-soft">
            Tỷ lệ hồ sơ ứng viên hiện tại đang thiếu so với yêu cầu bắt buộc của JD — bấm vào kỹ năng để lọc nhanh các vị trí liên quan
          </p>
        </div>
        <Chip tone="danger">Điểm nghẽn nguồn CV</Chip>
      </div>

      <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
        {scarceSkills.map((item) => {
          const pct = Math.round((item.missing / item.total) * 100);
          const severe = pct >= 50;
          return (
            <button
              key={item.skill}
              type="button"
              onClick={() => onSelectSkill(item.skill)}
              className="cursor-pointer rounded-[12px] border border-line bg-subtle/35 p-3 text-left transition-colors hover:border-line-strong hover:bg-subtle/70"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-ink">{item.skill}</span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    severe ? "text-danger" : "text-amber"
                  }`}
                >
                  {pct}% thiếu ({item.missing}/{item.total} CV)
                </span>
              </div>
              <div className="mt-2 h-1.75 overflow-hidden rounded-full bg-subtle">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    severe ? "bg-danger" : "bg-amber"
                  }`}
                  style={{ width: `${Math.min(100, Math.max(6, pct))}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
