"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import {
  CANDIDATE_STATUS_LABEL,
  RATING_LABEL,
  ratingOf,
  type Rating,
} from "@/lib/jobs";
import type { Candidate, CandidateStatus, Job } from "@/lib/types";
import { Button } from "@/components/ui";
import { Chip, ChipList } from "./bits";

function scoreColorClass(score: number): { text: string; bar: string } {
  if (score >= 75) return { text: "text-positive", bar: "bg-positive" };
  if (score >= 60) return { text: "text-accent", bar: "bg-accent" };
  if (score >= 40) return { text: "text-amber", bar: "bg-amber" };
  return { text: "text-danger", bar: "bg-danger" };
}

const RATING_BADGE: Record<Rating, string> = {
  very_good: "border-positive/25 bg-positive-soft text-positive",
  good: "border-accent/25 bg-accent-soft text-accent",
  consider: "border-amber/30 bg-amber-soft text-amber",
  not_good: "border-danger/30 bg-danger-soft text-danger",
  unknown: "border-line bg-subtle text-soft",
};

const STATUS_BADGE: Record<CandidateStatus, string> = {
  new: "border-line bg-subtle text-soft",
  shortlisted: "border-amber/30 bg-amber-soft text-amber",
  interview: "border-accent/25 bg-accent-soft text-accent",
  hired: "border-positive/25 bg-positive-soft text-positive",
  rejected: "border-line bg-subtle text-muted",
};

export function CandidateCompareModal({
  job,
  candidates,
  rankOf,
  showRank,
  embeddingWeight,
  onRemove,
  onClose,
}: {
  job: Job;
  candidates: Candidate[];
  rankOf: Map<string, number>;
  showRank: boolean;
  embeddingWeight?: number;
  onRemove: (id: string) => void;
  onClose: () => void;
}) {
  const embW = embeddingWeight ?? job.embedding_weight ?? 40;
  const llmW = 100 - embW;
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  if (candidates.length < 2 || typeof document === "undefined") return null;

  const maxOf = (vals: number[]) => {
    const max = Math.max(...vals);
    const min = Math.min(...vals);
    return max > 0 && max > min ? max : null;
  };

  const bestFinal = maxOf(candidates.map((c) => c.match.final_score));
  const bestEmbed = maxOf(candidates.map((c) => c.match.embedding_score));
  const bestLlm = maxOf(candidates.map((c) => c.match.llm_score));
  const bestExp = maxOf(candidates.map((c) => c.parsed.total_years_experience ?? 0));
  const bestMatched = maxOf(candidates.map((c) => c.match.matched_skills.length));
  const totalReqSkills = job.parsed.required_skills.length;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="So sánh ứng viên trực tiếp"
      data-testid="compare-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px] sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-[14px] border border-line bg-panel shadow-2xl">
        {/* Tiêu đề hộp thoại */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line bg-panel px-5 py-3.5 sm:px-6">
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight text-ink">
              So sánh trực tiếp ({candidates.length} hồ sơ)
            </h2>
            <p className="mt-0.5 text-xs text-soft">
              Vị trí: <b className="text-ink">{job.title}</b> · Nhấn phím Esc hoặc chạm vùng ngoài để đóng.
            </p>
          </div>
          <Button variant="secondary" small onClick={onClose}>
            <span>Đóng</span>
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </Button>
        </div>

        {/* Bảng ma trận đối chiếu */}
        <div className="min-h-0 flex-1 overflow-auto px-4 pb-5 sm:px-6 sm:pb-6">
          <table className="w-full min-w-[660px] table-fixed border-collapse text-left text-sm">
            <thead className="sticky top-0 z-10 bg-panel">
              <tr className="border-b border-line">
                <th className="w-40 py-3.5 pr-4 pl-2 align-top text-[13px] font-semibold text-soft sm:w-44">
                  Tiêu chí đối chiếu
                </th>
                {candidates.map((c) => {
                  const rank = rankOf.get(c.id);
                  return (
                    <th key={c.id} className="px-3 py-3.5 align-top">
                      <div className="flex items-start justify-between gap-2 rounded-[10px] border border-line bg-subtle/50 p-3">
                        <div className="min-w-0">
                          {showRank && rank != null && (
                            <span className="mb-1 inline-block rounded-[6px] border border-line bg-card px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-soft">
                              Hạng #{rank}
                            </span>
                          )}
                          <div className="break-words font-display text-sm font-bold text-ink sm:text-[15px]">
                            {c.parsed.full_name || c.filename}
                          </div>
                          <div className="mt-0.5 break-all text-xs font-normal text-soft">
                            {c.parsed.email || c.filename}
                          </div>
                          {c.parsed.phone && (
                            <div className="text-xs font-normal tabular-nums text-soft">{c.parsed.phone}</div>
                          )}
                        </div>
                        {candidates.length > 2 && (
                          <button
                            type="button"
                            title="Bỏ hồ sơ này khỏi bảng so sánh"
                            aria-label={`Bỏ ${c.parsed.full_name || c.filename} khỏi bảng so sánh`}
                            onClick={() => onRemove(c.id)}
                            className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-soft transition-colors hover:bg-danger-soft hover:text-danger"
                          >
                            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M18 6 6 18" />
                              <path d="m6 6 12 12" />
                            </svg>
                          </button>
                        )}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody className="divide-y divide-line">
              {/* 1. Điểm tổng & Đề xuất */}
              <tr>
                <td className="py-3.5 pr-4 pl-2 align-top text-[13px] font-semibold text-soft">
                  Điểm tổng & đề xuất
                </td>
                {candidates.map((c) => {
                  const score = c.match.final_score;
                  const tone = scoreColorClass(score);
                  const rating = ratingOf(c);
                  const isBest = bestFinal !== null && score === bestFinal;
                  return (
                    <td key={c.id} className="px-3 py-3.5 align-top">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`font-display text-2xl font-bold tabular-nums ${tone.text}`}>
                          {Math.round(score)}/100
                        </span>
                        {isBest && <Chip tone="positive">Điểm cao nhất</Chip>}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <span className={`inline-block rounded-[6px] border px-2 py-0.5 text-xs font-semibold ${RATING_BADGE[rating]}`}>
                          {c.match.recommendation || RATING_LABEL[rating]}
                        </span>
                        <span className={`inline-block rounded-[6px] border px-2 py-0.5 text-xs font-semibold ${STATUS_BADGE[c.status ?? "new"]}`}>
                          {CANDIDATE_STATUS_LABEL[c.status ?? "new"]}
                        </span>
                      </div>
                    </td>
                  );
                })}
              </tr>

              {/* 2. Kỹ năng bắt buộc còn thiếu (Đưa lên ngay hàng 2 để so lỗ hổng kỹ năng) */}
              <tr className="bg-danger-soft/20">
                <td className="py-3.5 pr-4 pl-2 align-top text-[13px] font-semibold text-danger">
                  Kỹ năng bắt buộc thiếu
                </td>
                {candidates.map((c) => {
                  const missing = c.match.missing_required_skills;
                  return (
                    <td key={c.id} className="px-3 py-3.5 align-top">
                      {missing.length ? (
                        <>
                          <div className="mb-1.5 text-xs font-semibold tabular-nums text-danger">
                            Thiếu {missing.length} kỹ năng
                          </div>
                          <ChipList items={missing} tone="danger" icon="missing" />
                        </>
                      ) : (
                        <Chip tone="positive" icon="check">
                          Đáp ứng đủ 100% yêu cầu
                        </Chip>
                      )}
                    </td>
                  );
                })}
              </tr>

              {/* 3. Kỹ năng bắt buộc đã khớp */}
              <tr>
                <td className="py-3.5 pr-4 pl-2 align-top text-[13px] font-semibold text-soft">
                  Kỹ năng bắt buộc khớp
                </td>
                {candidates.map((c) => {
                  const matched = c.match.matched_skills;
                  const isBest = bestMatched !== null && matched.length === bestMatched;
                  return (
                    <td key={c.id} className="px-3 py-3.5 align-top">
                      <div className="mb-2 flex items-center gap-2 text-xs font-semibold tabular-nums text-ink">
                        <span>
                          Đạt {matched.length}
                          {totalReqSkills > 0 ? `/${totalReqSkills}` : ""} kỹ năng
                        </span>
                        {isBest && <Chip tone="positive">Khớp nhiều nhất</Chip>}
                      </div>
                      {matched.length ? (
                        <ChipList items={matched} tone="default" icon="check" />
                      ) : (
                        <span className="text-xs text-soft">Chưa khớp kỹ năng bắt buộc nào.</span>
                      )}
                    </td>
                  );
                })}
              </tr>

              {/* 4. Kinh nghiệm */}
              <tr>
                <td className="py-3.5 pr-4 pl-2 align-top text-[13px] font-semibold text-soft">
                  Kinh nghiệm
                </td>
                {candidates.map((c) => {
                  const yrs = c.parsed.total_years_experience;
                  const isBest = bestExp !== null && (yrs ?? 0) === bestExp;
                  return (
                    <td key={c.id} className="px-3 py-3.5 align-top">
                      <div className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                        <span className="tabular-nums">{yrs != null ? `${yrs} năm` : "Chưa rõ số năm"}</span>
                        {isBest && <Chip tone="accent">Nhiều nhất</Chip>}
                      </div>
                      {c.match.experience_fit && (
                        <p className="mt-1 text-xs leading-relaxed text-soft">{c.match.experience_fit}</p>
                      )}
                    </td>
                  );
                })}
              </tr>

              {/* 5. Điểm thành phần */}
              <tr>
                <td className="py-3.5 pr-4 pl-2 align-top text-[13px] font-semibold text-soft">
                  Điểm thành phần
                </td>
                {candidates.map((c) => {
                  const emb = c.match.embedding_score;
                  const llm = c.match.llm_score;
                  return (
                    <td key={c.id} className="px-3 py-3.5 align-top">
                      <div className="flex flex-col gap-1.5 text-xs">
                        <div className="flex items-center justify-between rounded-[8px] border border-line bg-subtle/45 px-2.5 py-1.5">
                          <span className="text-soft">Ngữ nghĩa ({embW}%)</span>
                          <span className={`font-bold tabular-nums ${scoreColorClass(emb).text}`}>
                            {Math.round(emb)}
                            {bestEmbed !== null && emb === bestEmbed ? " · Cao nhất" : ""}
                          </span>
                        </div>
                        <div className="flex items-center justify-between rounded-[8px] border border-line bg-subtle/45 px-2.5 py-1.5">
                          <span className="text-soft">Đánh giá AI ({llmW}%)</span>
                          <span className={`font-bold tabular-nums ${scoreColorClass(llm).text}`}>
                            {Math.round(llm)}
                            {bestLlm !== null && llm === bestLlm ? " · Cao nhất" : ""}
                          </span>
                        </div>
                        {c.match.preferred_skill_score != null && (
                          <div className="flex items-center justify-between rounded-[8px] border border-line bg-subtle/45 px-2.5 py-1.5">
                            <span className="text-soft">Kỹ năng ưu tiên</span>
                            <span className={`font-bold tabular-nums ${scoreColorClass(c.match.preferred_skill_score).text}`}>
                              {Math.round(c.match.preferred_skill_score)}%
                            </span>
                          </div>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>

              {/* 6. Điểm mạnh */}
              <tr>
                <td className="py-3.5 pr-4 pl-2 align-top text-[13px] font-semibold text-positive">
                  Điểm mạnh
                </td>
                {candidates.map((c) => (
                  <td key={c.id} className="px-3 py-3.5 align-top">
                    {c.match.strengths.length ? (
                      <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink">
                        {c.match.strengths.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-xs text-soft">—</span>
                    )}
                  </td>
                ))}
              </tr>

              {/* 7. Điểm cần lưu ý */}
              <tr>
                <td className="py-3.5 pr-4 pl-2 align-top text-[13px] font-semibold text-danger">
                  Điểm cần lưu ý
                </td>
                {candidates.map((c) => (
                  <td key={c.id} className="px-3 py-3.5 align-top">
                    {c.match.concerns.length ? (
                      <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink">
                        {c.match.concerns.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-xs text-positive">Không có rủi ro đáng chú ý.</span>
                    )}
                  </td>
                ))}
              </tr>

              {/* 8. Học vấn & Ngoại ngữ */}
              <tr>
                <td className="py-3.5 pr-4 pl-2 align-top text-[13px] font-semibold text-soft">
                  Học vấn & ngoại ngữ
                </td>
                {candidates.map((c) => (
                  <td key={c.id} className="px-3 py-3.5 align-top text-xs">
                    {c.parsed.education.length ? (
                      <ul className="space-y-1.5">
                        {c.parsed.education.map((e, i) => (
                          <li key={i}>
                            <div className="font-semibold text-ink">{e.school || "—"}</div>
                            <div className="text-soft">
                              {[e.degree, e.major, e.graduation_year].filter(Boolean).join(" · ")}
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="text-soft">Chưa rõ học vấn</div>
                    )}
                    {c.parsed.languages.length > 0 && (
                      <div className="mt-2">
                        <ChipList items={c.parsed.languages} tone="accent" />
                      </div>
                    )}
                  </td>
                ))}
              </tr>

              {/* 9. Nhận xét tổng hợp của AI */}
              <tr>
                <td className="py-3.5 pr-4 pl-2 align-top text-[13px] font-semibold text-soft">
                  Nhận xét tổng hợp
                </td>
                {candidates.map((c) => (
                  <td key={c.id} className="px-3 py-3.5 align-top text-xs leading-relaxed text-soft">
                    {c.match.explanation || "—"}
                  </td>
                ))}
              </tr>

              {/* 10. Ghi chú nội bộ HR */}
              {showRank && candidates.some((c) => c.recruiter_note) && (
                <tr>
                  <td className="py-3.5 pr-4 pl-2 align-top text-[13px] font-semibold text-amber">
                    Ghi chú nội bộ HR
                  </td>
                  {candidates.map((c) => (
                    <td key={c.id} className="px-3 py-3.5 align-top text-xs leading-relaxed text-ink">
                      {c.recruiter_note || <span className="text-soft">—</span>}
                    </td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>,
    document.body,
  );
}
