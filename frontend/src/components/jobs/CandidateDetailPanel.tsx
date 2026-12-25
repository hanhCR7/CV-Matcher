"use client";

import { useState, type ReactNode } from "react";
import { errorMessage, formatDate, getCandidateFileUrl } from "@/lib/jobs";
import type { Candidate } from "@/lib/types";
import { Alert, Button } from "@/components/ui";
import { ChipList } from "./bits";

/** Phân tầng màu điểm rõ ràng: Đạt cao (xanh rêu trầm), Khá (Lam Hồ Sơ), Cân nhắc (Đồng), Thấp (Đỏ Thiếu Hụt) */
export function scoreVisual(score: number): {
  numText: string;
  leftBar: string;
  badge: string;
} {
  if (score >= 75) {
    return {
      numText: "text-positive",
      leftBar: "border-l-positive",
      badge: "border-positive/25 bg-positive-soft text-positive",
    };
  }
  if (score >= 60) {
    return {
      numText: "text-accent",
      leftBar: "border-l-accent",
      badge: "border-accent/25 bg-accent-soft text-accent",
    };
  }
  if (score >= 40) {
    return {
      numText: "text-amber",
      leftBar: "border-l-amber",
      badge: "border-amber/30 bg-amber-soft text-amber",
    };
  }
  return {
    numText: "text-danger",
    leftBar: "border-l-danger",
    badge: "border-danger/30 bg-danger-soft text-danger",
  };
}

function Section({ title, className = "", children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <div>
      <h4 className={`mb-2 text-[13px] font-semibold text-soft ${className}`}>{title}</h4>
      {children}
    </div>
  );
}

function ScoreBox({ label, value }: { label: string; value: number }) {
  const visual = scoreVisual(value);
  return (
    <div className="flex items-center justify-between rounded-[10px] border border-line bg-subtle/45 px-3.5 py-2.5">
      <span className="text-xs font-medium text-soft">{label}</span>
      <span className={`font-display text-lg font-bold tabular-nums ${visual.numText}`}>
        {Math.round(value)}
      </span>
    </div>
  );
}

const muted = <p className="text-[13px] text-soft">Chưa có thông tin trích xuất.</p>;

export function CandidateDetailPanel({
  candidate,
  embeddingWeight,
  editable,
  confirmDelete,
  deleteLabel,
  onRequestDelete,
}: {
  candidate: Candidate;
  embeddingWeight: number;
  editable: boolean;
  confirmDelete: boolean;
  deleteLabel: string;
  onRequestDelete: () => void;
}) {
  const p = candidate.parsed;
  const m = candidate.match;
  const [fileBusy, setFileBusy] = useState(false);
  const [fileError, setFileError] = useState("");

  async function openOriginalFile() {
    setFileBusy(true);
    setFileError("");
    try {
      const res = await getCandidateFileUrl(candidate.id);
      window.open(res.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setFileError(errorMessage(err));
    } finally {
      setFileBusy(false);
    }
  }

  return (
    <div className="mt-4 animate-fade-up border-t border-line pt-4">
      {m.explanation && (
        <div className="mb-4 rounded-[10px] border border-line bg-subtle/45 px-3.5 py-3 text-sm leading-relaxed text-ink">
          <span className="font-semibold text-soft">Nhận xét tổng hợp: </span>
          {m.explanation}
        </div>
      )}

      {(m.warnings?.length ?? 0) > 0 && (
        <div className="mb-5" data-testid="match-warnings">
          <Alert kind="warn">
            <div className="font-semibold">Cần HR kiểm tra thủ công</div>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {m.warnings?.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </Alert>
        </div>
      )}

      <div className="mb-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <ScoreBox label="Điểm tổng hợp" value={m.final_score} />
        <ScoreBox label={`Độ khớp ngữ nghĩa (${embeddingWeight}%)`} value={m.embedding_score} />
        <ScoreBox label={`Đánh giá chuyên sâu AI (${100 - embeddingWeight}%)`} value={m.llm_score} />
      </div>

      <div className="mb-5 grid gap-3.5 md:grid-cols-2">
        <div className="rounded-[10px] border border-positive/25 bg-positive-soft p-3.5">
          <Section title="Điểm mạnh nổi bật" className="text-positive!">
            <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink sm:text-[13px]">
              {(m.strengths.length ? m.strengths : ["Chưa ghi nhận điểm mạnh nổi bật."]).map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </Section>
        </div>
        <div className="rounded-[10px] border border-danger/25 bg-danger-soft p-3.5">
          <Section title="Điểm cần lưu ý / kiểm chứng khi phỏng vấn" className="text-danger!">
            <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink sm:text-[13px]">
              {(m.concerns.length ? m.concerns : ["Không có điểm rủi ro đáng chú ý."]).map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </Section>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Section title="Thông tin liên hệ & tệp gốc">
            <dl className="grid grid-cols-[104px_1fr] gap-x-3 gap-y-1.5 text-[13px]">
              <dt className="text-soft">Email</dt>
              <dd className="break-all font-medium text-ink">{p.email || "—"}</dd>
              <dt className="text-soft">Điện thoại</dt>
              <dd className="font-medium tabular-nums text-ink">{p.phone || "—"}</dd>
              <dt className="text-soft">Địa điểm</dt>
              <dd className="text-ink">{p.location || "—"}</dd>
              <dt className="text-soft">Tệp CV</dt>
              <dd className="break-all text-soft">
                <div className="flex flex-wrap items-center gap-2">
                  <span>{candidate.filename}</span>
                  {candidate.storage_key && (
                    <Button
                      type="button"
                      variant="secondary"
                      small
                      disabled={fileBusy}
                      data-testid="open-original-cv-btn"
                      onClick={openOriginalFile}
                    >
                      {fileBusy ? "Đang mở…" : "Xem / tải CV gốc"}
                    </Button>
                  )}
                </div>
                {fileError && <p className="mt-1 text-xs text-danger">{fileError}</p>}
              </dd>
              <dt className="text-soft">Ngày nộp</dt>
              <dd className="tabular-nums text-ink">{formatDate(candidate.created_at)}</dd>
            </dl>
          </Section>

          <Section title="Toàn bộ kỹ năng trích xuất từ CV">
            {p.skills.length ? <ChipList items={p.skills} /> : muted}
          </Section>

          {(m.preferred_skill_score != null || (m.preferred_matched_skills?.length ?? 0) > 0) && (
            <Section
              title={
                m.preferred_skill_score != null
                  ? `Kỹ năng ưu tiên đã khớp (${Math.round(m.preferred_skill_score)}%)`
                  : "Kỹ năng ưu tiên đã khớp"
              }
            >
              {(m.preferred_matched_skills?.length ?? 0) > 0 ? (
                <ChipList items={m.preferred_matched_skills ?? []} tone="accent" icon="check" />
              ) : (
                <p className="text-[13px] text-soft">Chưa khớp kỹ năng ưu tiên nào của JD.</p>
              )}
            </Section>
          )}

          <Section title="Học vấn">
            {p.education.length ? (
              <ul className="flex flex-col gap-2 text-[13px]">
                {p.education.map((e, i) => (
                  <li key={i} className="rounded-[10px] border border-line bg-subtle/40 px-3 py-2">
                    <div className="font-semibold text-ink">{e.school || "—"}</div>
                    <div className="mt-0.5 text-xs text-soft">
                      {[e.degree, e.major, e.graduation_year].filter(Boolean).join(" · ") || "—"}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              muted
            )}
          </Section>

          {(p.certifications.length > 0 || p.languages.length > 0) && (
            <Section title="Chứng chỉ & ngoại ngữ">
              <div className="flex flex-col gap-2">
                <ChipList items={p.certifications} />
                <ChipList items={p.languages} tone="accent" />
              </div>
            </Section>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <Section title="Lịch sử kinh nghiệm làm việc">
            {p.work_experience.length ? (
              <ol className="flex flex-col gap-3.5 border-l border-line-strong pl-4">
                {p.work_experience.map((w, i) => (
                  <li key={i} className="relative">
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 -left-[20.5px] h-2 w-2 rounded-full bg-accent ring-3 ring-card"
                    />
                    <div className="text-[13px] font-semibold text-ink">{w.title || "—"}</div>
                    <div className="text-xs text-soft">
                      {[
                        w.company,
                        [w.start_date, w.end_date].filter(Boolean).join(" – "),
                        w.duration_years != null ? `${w.duration_years} năm` : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                    {w.description && (
                      <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-soft">
                        {w.description}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              muted
            )}
          </Section>

          {(m.experience_fit || p.summary) && (
            <div className="flex flex-col gap-2 rounded-[10px] border border-line bg-subtle/40 p-3.5 text-xs leading-relaxed text-soft">
              {m.experience_fit && (
                <p>
                  <b className="text-ink">Đánh giá độ khớp kinh nghiệm:</b> {m.experience_fit}
                </p>
              )}
              {p.summary && (
                <p>
                  <b className="text-ink">Tóm tắt hồ sơ:</b> {p.summary}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {editable && !confirmDelete && (
        <div className="mt-4 flex justify-end border-t border-line pt-3">
          <Button variant="danger" small onClick={onRequestDelete}>
            {deleteLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
