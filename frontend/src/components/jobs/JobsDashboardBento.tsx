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
  topCandidates: { job: Job; candidate: Candidate }[];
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

const CANDIDATE_STATUS_CHIP_TONE: Record<
  CandidateStatus,
  "default" | "accent" | "amber" | "positive" | "danger"
> = {
  new: "amber",
  shortlisted: "accent",
  interview: "positive",
  hired: "positive",
  rejected: "default",
};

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
  const activePipelineCount =
    stats.byStatus.shortlisted + stats.byStatus.interview + stats.byStatus.hired;

  return (
    <section
      aria-label="Tổng quan tuyển dụng và ứng viên nổi bật"
      className="mt-4 grid grid-cols-1 gap-3.5 lg:grid-cols-[1.38fr_1fr]"
    >
      {/* Left: Tổng quan tuyển dụng (thu gọn để thấy hàng thẻ đầu tiên) */}
      <div className="bento-float flex flex-col justify-between p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold text-ink">
              Tổng quan tuyển dụng
            </h2>
            <p className="text-xs text-soft">
              Từ <b className="tabular-nums text-ink">{stats.managedJobsCount}</b> vị trí bạn phụ trách
            </p>
          </div>
          {stats.avgScore !== null ? (
            <Chip tone="positive" className="font-semibold tabular-nums">
              TB {stats.avgScore.toFixed(1)}/100
            </Chip>
          ) : (
            <Chip>Chưa có CV</Chip>
          )}
        </div>

        {/* 4 KPIs gọn gàng */}
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-[10px] px-2 py-1.5">
            <div className="font-display text-2xl font-bold tabular-nums leading-none text-ink">
              {stats.totalJobs}
            </div>
            <div className="mt-1 text-xs font-medium text-soft">Vị trí mở</div>
            {userRole === "recruiter" && (
              <div className="mt-0.5 text-[11px] font-medium tabular-nums text-accent">
                {mineCount} của bạn
              </div>
            )}
          </div>

          <div className="rounded-[10px] px-2 py-1.5">
            <div className="font-display text-2xl font-bold tabular-nums leading-none text-ink">
              {stats.totalSystemCvs}
            </div>
            <div className="mt-1 text-xs font-medium text-soft">CV đã chấm</div>
          </div>

          <button
            type="button"
            onClick={onToggleNeedsTriage}
            className={`cursor-pointer rounded-[10px] border px-2.5 py-1.5 text-left transition-colors ${
              stats.byStatus.new > 0
                ? "border-amber/30 bg-amber-soft/75 hover:border-amber"
                : "border-transparent hover:bg-subtle/60"
            }`}
          >
            <div className="flex items-center gap-1.5">
              <span
                className={`font-display text-2xl font-bold tabular-nums leading-none ${
                  stats.byStatus.new > 0 ? "text-amber" : "text-ink"
                }`}
              >
                {stats.byStatus.new}
              </span>
              {stats.byStatus.new > 0 && (
                <span className="h-1.75 w-1.75 rounded-full bg-amber" aria-hidden="true" />
              )}
            </div>
            <div
              className={`mt-1 text-xs font-medium ${
                stats.byStatus.new > 0 ? "text-amber" : "text-soft"
              }`}
            >
              CV chờ lọc
            </div>
          </button>

          <div className="rounded-[10px] px-2 py-1.5">
            <div className="font-display text-2xl font-bold tabular-nums leading-none text-positive">
              {activePipelineCount}
            </div>
            <div className="mt-1 text-xs font-medium text-soft">Shortlist & PV</div>
            {stats.managedCandidates > 0 && (
              <div className="mt-0.5 text-[11px] font-medium tabular-nums text-positive">
                {Math.round((activePipelineCount / stats.managedCandidates) * 100)}%
              </div>
            )}
          </div>
        </div>

        {/* Interactive Stacked Pipeline Bar */}
        <div className="mt-3 border-t border-line pt-2.5">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-ink">
              Phân bổ <span className="tabular-nums">{stats.managedCandidates}</span> hồ sơ
            </span>
            {stageLens !== "all" ? (
              <button
                type="button"
                onClick={() => onChangeStageLens("all")}
                className="cursor-pointer font-semibold text-accent hover:underline"
              >
                Lọc: {CANDIDATE_STATUS_LABEL[stageLens]} (Bỏ lọc)
              </button>
            ) : (
              <span className="text-xs text-soft">
                Bấm chặng để lọc
              </span>
            )}
          </div>

          <PipelineBar
            total={stats.managedCandidates}
            byStatus={stats.byStatus}
            loading={pulseLoading}
            compact
          />

          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
            {(
              [
                { key: "new", color: "bg-slate-500", label: "Mới" },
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

      {/* Right Panel: Top 3 Ứng viên nổi bật kèm trạng thái rõ ràng */}
      <div className="bento-float flex flex-col p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold text-ink">
              Ứng viên nổi bật
            </h2>
            <p className="text-xs text-soft">
              Ưu tiên hồ sơ chờ duyệt và điểm cao nhất
            </p>
          </div>
          {stats.jobsWithNew.length > 0 && (
            <Chip tone="amber">{stats.jobsWithNew.length} vị trí có CV mới</Chip>
          )}
        </div>

        <div className="mt-2.5 flex flex-1 flex-col justify-center gap-2">
          {stats.topCandidates.length > 0 ? (
            stats.topCandidates.map(({ job, candidate }) => {
              const st: CandidateStatus = candidate.status ?? "new";
              return (
                <Link
                  key={candidate.id}
                  href={`/jobs/${job.id}`}
                  className="flex items-center justify-between gap-2.5 rounded-[10px] border border-line bg-subtle/35 px-3 py-2 transition-colors hover:border-line-strong hover:bg-subtle/70"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="w-11 shrink-0 text-right font-display text-sm font-bold tabular-nums text-positive">
                      {Math.round(candidate.match.final_score)}
                      <span className="text-[11px] font-normal text-muted">đ</span>
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-semibold text-ink">
                        {candidate.parsed.full_name || candidate.filename}
                      </div>
                      <div className="truncate text-xs text-soft">{job.title}</div>
                    </div>
                  </div>
                  <Chip tone={CANDIDATE_STATUS_CHIP_TONE[st]} className="shrink-0">
                    {CANDIDATE_STATUS_LABEL[st]}
                  </Chip>
                </Link>
              );
            })
          ) : (
            <div className="rounded-[10px] border border-dashed border-line bg-subtle/30 px-3.5 py-5 text-center text-xs text-soft">
              {pulseLoading
                ? "Đang tải dữ liệu ứng viên…"
                : "Chưa có hồ sơ ứng viên nào được chấm điểm."}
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
    <section className="bento-float mt-6 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-[15px] font-bold text-ink">
            Kỹ năng thiếu nhiều nhất
          </h2>
          <p className="mt-0.5 text-xs text-soft">
            Bấm vào một kỹ năng để lọc nhanh các vị trí liên quan
          </p>
        </div>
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
