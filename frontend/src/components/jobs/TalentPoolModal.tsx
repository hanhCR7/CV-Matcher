"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  CANDIDATE_STATUS_LABEL,
  errorMessage,
  getJobTalentPool,
} from "@/lib/jobs";
import type { Job, TalentPoolMatch } from "@/lib/types";
import { Alert, Button, Spinner } from "@/components/ui";
import { Chip, ChipList } from "./bits";

function scoreTone(score: number): string {
  if (score >= 75) return "text-positive";
  if (score >= 60) return "text-accent";
  if (score >= 40) return "text-amber";
  return "text-danger";
}

export function TalentPoolModal({
  job,
  onClose,
}: {
  job: Job;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [matches, setMatches] = useState<TalentPoolMatch[]>([]);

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

  useEffect(() => {
    let alive = true;
    getJobTalentPool(job.id, 12, 0)
      .then((rows) => {
        if (alive) setMatches(rows);
      })
      .catch((err) => {
        if (alive) setError(errorMessage(err));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [job.id]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gợi ý ứng viên từ Talent Pool"
      data-testid="talent-pool-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px] sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl animate-fade-up flex-col overflow-hidden rounded-[14px] border border-line bg-panel shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight text-ink">
              Gợi ý từ Talent Pool
            </h2>
            <p className="mt-0.5 text-xs text-soft">
              Tìm ứng viên phù hợp với <b className="text-ink">{job.title}</b> từ các vị trí tuyển dụng khác bạn đang quản lý.
            </p>
          </div>
          <Button variant="secondary" small onClick={onClose}>
            Đóng
          </Button>
        </div>

        <div className="overflow-auto p-5">
          {loading ? (
            <div className="py-8">
              <Spinner label="Đang đối chiếu vector ngữ nghĩa & kỹ năng trong kho ứng viên…" />
            </div>
          ) : error ? (
            <Alert kind="error">{error}</Alert>
          ) : matches.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-line-strong bg-subtle/40 px-4 py-8 text-center text-sm text-soft">
              Chưa tìm thấy ứng viên nào từ các vị trí khác phù hợp với JD này.
            </div>
          ) : (
            <ul className="flex flex-col gap-3">
              {matches.map((m) => (
                <li
                  key={m.candidate_id}
                  className="rounded-[12px] border border-line bg-card p-4 transition-colors hover:border-accent/40"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold text-ink sm:text-[15px]">
                          {m.full_name}
                        </span>
                        <Chip tone="default">
                          {CANDIDATE_STATUS_LABEL[m.status] ?? m.status}
                        </Chip>
                      </div>
                      {m.email && (
                        <div className="mt-0.5 break-all text-xs text-soft">{m.email}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <div className={`font-display text-xl font-bold tabular-nums ${scoreTone(m.similarity_score)}`}>
                          {Math.round(m.similarity_score)}%
                        </div>
                        <div className="text-[11px] text-soft">Độ tương đồng</div>
                      </div>
                      <Link
                        href={`/jobs/${encodeURIComponent(m.source_job_id)}`}
                        className="rounded-[8px] border border-line bg-subtle px-2.5 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-accent hover:text-accent"
                        onClick={onClose}
                      >
                        Xem vị trí gốc →
                      </Link>
                    </div>
                  </div>

                  {m.matched_skills.length > 0 && (
                    <div className="mt-3">
                      <div className="mb-1.5 text-[11px] font-semibold text-soft">
                        Kỹ năng khớp với vị trí này ({m.matched_skills.length})
                      </div>
                      <ChipList items={m.matched_skills} tone="positive" icon="check" />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
