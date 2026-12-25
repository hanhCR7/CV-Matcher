"use client";

import Link from "next/link";
import { formatDate } from "@/lib/jobs";
import type { Job } from "@/lib/types";
import { ButtonLink, Skeleton } from "@/components/ui";
import { Chip } from "./bits";
import { normalizeJobSkill, PipelineBar, type JobPulse } from "./JobsDashboardBento";

function shortLocation(loc: string): string {
  const parts = loc
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length <= 2) return loc.trim();
  return parts.slice(-2).join(", ");
}

export function SmartJobCard({
  job,
  mine,
  managed,
  pulse,
  index,
}: {
  job: Job;
  mine: boolean;
  managed: boolean;
  pulse?: JobPulse;
  index: number;
}) {
  const p = job.parsed;
  const skills = p.required_skills.slice(0, 3);
  const more = p.required_skills.length - skills.length;
  const newCount = pulse?.byStatus.new ?? 0;
  const hasCandidates = job.candidate_count > 0;
  const scarceNorm = pulse?.scarceSkill ? normalizeJobSkill(pulse.scarceSkill.skill) : null;
  const displayLocation = p.location ? shortLocation(p.location) : null;

  return (
    <Link
      href={`/jobs/${job.id}`}
      style={{ animationDelay: `${Math.min(index, 8) * 55}ms` }}
      className={`bento-float bento-float-interactive animate-fade-up group flex flex-col p-4.5 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-accent/25 ${
        newCount > 0 ? "border-accent/35" : ""
      }`}
    >
      {/* Hàng badge cố định 1 dòng để tiêu đề mọi thẻ luôn thẳng hàng */}
      <div className="flex min-h-6 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          {p.seniority_level ? (
            <Chip tone="accent">{p.seniority_level}</Chip>
          ) : (
            <Chip>Tuyển dụng</Chip>
          )}
          {mine && !managed && <Chip tone="info">Của bạn</Chip>}
        </div>

        {managed && hasCandidates && pulse && (
          newCount > 0 ? (
            <Chip tone="amber" className="shrink-0 font-semibold tabular-nums">
              +{newCount} CV mới
            </Chip>
          ) : (
            <Chip tone="positive" className="shrink-0">
              Đã lọc xong
            </Chip>
          )
        )}
      </div>

      <div className="mt-2.5 flex items-start justify-between gap-2">
        <h2 className="line-clamp-1 font-display text-base font-bold leading-snug text-ink transition-colors group-hover:text-accent">
          {job.title}
        </h2>
        <svg
          aria-hidden="true"
          className="mt-0.5 h-4 w-4 shrink-0 text-muted transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-accent"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5 12h14" />
          <path d="m12 5 7 7-7 7" />
        </svg>
      </div>

      {/* Địa điểm rút gọn màu xám đặt dưới tiêu đề để không đẩy lệch hàng */}
      <div className="mt-1 flex min-h-4.5 items-center gap-1 text-xs text-soft">
        {displayLocation && (
          <>
            <svg
              className="h-3.5 w-3.5 shrink-0 text-muted"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
            <span className="truncate" title={p.location || undefined}>
              {displayLocation}
            </span>
          </>
        )}
      </div>

      {p.summary && (
        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-soft">{p.summary}</p>
      )}

      {managed && pulse && pulse.total > 0 ? (
        <div className="mt-3.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-soft">Tiến độ lọc</span>
            {pulse.topScore !== null && (
              <span className="rounded-full bg-positive-soft px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-positive">
                Cao nhất {pulse.topScore}/100
              </span>
            )}
          </div>

          <PipelineBar total={pulse.total} byStatus={pulse.byStatus} compact />

          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs tabular-nums text-soft">
            <span>
              {pulse.byStatus.shortlisted} shortlist · {pulse.byStatus.interview} phỏng vấn
            </span>
            {pulse.scarceSkill ? (
              <span className="truncate font-medium text-danger">
                Ứng viên còn thiếu: {pulse.scarceSkill.skill}
              </span>
            ) : (
              <span className="font-medium text-positive">Khớp tốt</span>
            )}
          </div>
        </div>
      ) : (
        managed && !hasCandidates && (
          <div className="mt-3.5 rounded-[8px] border border-dashed border-line bg-subtle/35 px-3 py-2.5 text-center text-xs text-soft">
            Chưa có ứng viên
          </div>
        )
      )}

      {skills.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {skills.map((s) => {
            const isScarce = scarceNorm !== null && normalizeJobSkill(s) === scarceNorm;
            return (
              <Chip key={s} tone={isScarce ? "danger" : "default"}>
                {s}
              </Chip>
            );
          })}
          {more > 0 && <Chip>+{more}</Chip>}
        </div>
      )}

      <div className="flex-1" />

      <div className="mt-3.5 flex items-center justify-between border-t border-line pt-2.5 text-xs text-soft">
        <span className="inline-flex items-center gap-1.5">
          <svg className="h-3.5 w-3.5 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
            <path d="M16 3.13a4 4 0 0 1 0 7.75" />
          </svg>
          <span>
            <b className="tabular-nums text-ink">{job.candidate_count}</b> ứng viên · {formatDate(job.created_at)}
          </span>
        </span>
        <span className="font-semibold text-accent group-hover:underline">
          {managed
            ? !hasCandidates
              ? "Tải CV lên →"
              : newCount > 0
                ? "Sàng lọc →"
                : "Xếp hạng →"
            : "Ứng tuyển →"}
        </span>
      </div>
    </Link>
  );
}

export function LedgerSplitView({
  jobs,
  pulseMap,
  userId,
  isAdmin,
  inspectedJob,
  onInspect,
}: {
  jobs: Job[];
  pulseMap: Record<string, JobPulse>;
  userId: string | null;
  isAdmin: boolean;
  inspectedJob: Job | null;
  onInspect: (jobId: string) => void;
}) {
  const inspectedPulse = inspectedJob ? pulseMap[inspectedJob.id] : undefined;
  const inspectedEditable =
    !!inspectedJob && (isAdmin || (userId !== null && inspectedJob.owner_id === userId));

  return (
    <div
      data-testid="job-grid"
      className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2.35fr)_minmax(285px,1fr)]"
    >
      <div className="bento-float overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[660px] border-collapse text-left text-sm">
            <thead className="border-b border-line bg-subtle/65 text-xs font-semibold text-soft">
              <tr>
                <th className="px-4 py-3">Vị trí & Cấp bậc</th>
                <th className="px-3 py-3">CV mới</th>
                <th className="px-3 py-3">Phễu trạng thái</th>
                <th className="px-3 py-3">Cao nhất</th>
                <th className="px-3 py-3">Kỹ năng thiếu</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {jobs.map((j) => {
                const pulse = pulseMap[j.id];
                const selected = inspectedJob?.id === j.id;
                const editable = isAdmin || (userId !== null && j.owner_id === userId);
                return (
                  <tr
                    key={j.id}
                    onClick={() => onInspect(j.id)}
                    className={`cursor-pointer transition-colors ${
                      selected
                        ? "bg-accent-soft/55 shadow-[inset_3px_0_0_var(--accent)]"
                        : "hover:bg-subtle/40"
                    }`}
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/jobs/${j.id}`}
                        className="font-display text-[13.5px] font-bold text-ink hover:text-accent"
                      >
                        {j.title}
                      </Link>
                      <div className="mt-0.5 text-xs text-soft">
                        {[
                          j.parsed.seniority_level,
                          j.parsed.location,
                          `${j.parsed.required_skills.length} kỹ năng bắt buộc`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    </td>

                    <td className="px-3 py-3">
                      {editable && pulse ? (
                        pulse.byStatus.new > 0 ? (
                          <Chip tone="amber" className="font-mono font-semibold tabular-nums">
                            +{pulse.byStatus.new} mới
                          </Chip>
                        ) : (
                          <Chip>0 mới</Chip>
                        )
                      ) : (
                        <Chip>{j.candidate_count} CV</Chip>
                      )}
                    </td>

                    <td className="w-32 px-3 py-3">
                      {editable && pulse && pulse.total > 0 ? (
                        <div>
                          <PipelineBar total={pulse.total} byStatus={pulse.byStatus} compact />
                          <div className="mt-1 flex justify-between font-mono text-[10.5px] tabular-nums text-soft">
                            <span>{pulse.total} CV</span>
                            <span>
                              {pulse.byStatus.shortlisted} shortlist · {pulse.byStatus.interview} phỏng vấn
                            </span>
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs tabular-nums text-soft">{j.candidate_count} ứng viên</span>
                      )}
                    </td>

                    <td className="px-3 py-3">
                      {editable && pulse?.topScore != null ? (
                        <Chip tone="positive" className="font-mono font-semibold tabular-nums">
                          {pulse.topScore}/100
                        </Chip>
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </td>

                    <td className="px-3 py-3">
                      {editable && pulse && pulse.total > 0 ? (
                        pulse.scarceSkill ? (
                          <Chip tone="danger">
                            Thiếu {pulse.scarceSkill.skill} ({pulse.scarceSkill.missing}/{pulse.scarceSkill.total})
                          </Chip>
                        ) : (
                          <Chip tone="positive">Đủ nguồn</Chip>
                        )
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </td>

                    <td className="px-4 py-3 text-right">
                      <ButtonLink href={`/jobs/${j.id}`} variant="secondary" small>
                        Mở →
                      </ButtonLink>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {inspectedJob && (
        <aside className="bento-float p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2 border-b border-line pb-3">
            <div className="min-w-0">
              <div className="text-xs font-medium text-soft">Xem nhanh</div>
              <h3 className="mt-0.5 truncate font-display text-sm font-bold text-ink">
                {inspectedJob.title}
              </h3>
            </div>
            <Chip tone="accent">Đang chọn</Chip>
          </div>

          {inspectedEditable && inspectedPulse && inspectedPulse.candidates.length > 0 ? (
            <div className="mt-3.5 flex flex-col gap-2.5">
              <div className="text-xs text-soft">
                Top {Math.min(3, inspectedPulse.candidates.length)} ứng viên dẫn đầu (chưa cần chuyển trang):
              </div>

              {inspectedPulse.candidates.slice(0, 3).map((c, idx) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 rounded-[10px] border border-line bg-subtle/40 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-ink">
                      #{idx + 1} {c.parsed.full_name || c.filename}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-soft">
                      {c.parsed.total_years_experience != null
                        ? `${c.parsed.total_years_experience} năm KN · `
                        : ""}
                      {c.match.missing_required_skills.length > 0 ? (
                        <span className="text-danger">
                          Thiếu {c.match.missing_required_skills.slice(0, 2).join(", ")}
                        </span>
                      ) : (
                        <span className="text-positive">Đạt đủ kỹ năng bắt buộc</span>
                      )}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-sm font-bold tabular-nums text-positive">
                    {Math.round(c.match.final_score)}
                  </span>
                </div>
              ))}

              <ButtonLink href={`/jobs/${inspectedJob.id}`} className="mt-1 w-full">
                {inspectedPulse.byStatus.new > 0
                  ? `Duyệt ${inspectedPulse.byStatus.new} CV mới →`
                  : "Xem danh sách ứng viên →"}
              </ButtonLink>
            </div>
          ) : (
            <div className="mt-3.5 flex flex-col gap-3 text-xs text-soft">
              <p>
                {inspectedJob.candidate_count === 0
                  ? "Vị trí này hiện chưa có hồ sơ ứng viên nào được tải lên."
                  : `Vị trí này có ${inspectedJob.candidate_count} hồ sơ ứng viên (do nhà tuyển dụng khác phụ trách).`}
              </p>
              <ButtonLink href={`/jobs/${inspectedJob.id}`} variant="secondary" small className="w-full">
                Xem chi tiết vị trí →
              </ButtonLink>
            </div>
          )}
        </aside>
      )}
    </div>
  );
}

export function JobGridSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Đang tải danh sách vị trí…">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="bento-float flex flex-col p-5">
          <div className="flex gap-2">
            <Skeleton className="h-5 w-20 rounded-[6px]" />
            <Skeleton className="h-5 w-16 rounded-[6px]" />
          </div>
          <Skeleton className="mt-4 h-6 w-4/5" />
          <Skeleton className="mt-2.5 h-3.5 w-full" />
          <Skeleton className="mt-1.5 h-3.5 w-2/3" />
          <Skeleton className="mt-4 h-16 w-full rounded-[10px]" />
          <div className="mt-4 flex gap-1.5">
            <Skeleton className="h-5 w-14 rounded-[6px]" />
            <Skeleton className="h-5 w-16 rounded-[6px]" />
            <Skeleton className="h-5 w-12 rounded-[6px]" />
          </div>
          <div className="mt-5 flex items-center justify-between border-t border-line pt-3">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-16" />
          </div>
        </div>
      ))}
    </div>
  );
}
