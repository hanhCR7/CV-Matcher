"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  CANDIDATE_STATUS_LABEL,
  CANDIDATE_STATUS_ORDER,
  deleteCandidate,
  errorMessage,
  formatInterviewGuideText,
  generateInterviewGuide,
  RATING_LABEL,
  ratingOf,
  resolveCandidateEmail,
  updateCandidate,
  type Rating,
} from "@/lib/jobs";
import type { Candidate, CandidateStatus } from "@/lib/types";
import { Alert, Button, selectBaseClass } from "@/components/ui";
import { Chip } from "./bits";
import { CandidateDetailPanel, scoreVisual } from "./CandidateDetailPanel";
import { CandidateInterviewDrawer, CandidatePipelineDrawer } from "./CandidateDrawers";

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
  rejected: "border-line bg-subtle text-muted line-through decoration-muted/60",
};

function normalizeSkill(s: string): string {
  return s.trim().toLowerCase();
}

/** Thanh tiến độ mượt trực quan cho tỷ lệ đáp ứng kỹ năng bắt buộc của JD */
function SkillCoverageBar({ matchedCount, totalRequired }: { matchedCount: number; totalRequired: number }) {
  if (totalRequired <= 0) return null;
  const pct = Math.min(100, Math.round((matchedCount / totalRequired) * 100));
  const fillClass =
    pct >= 80 ? "bg-positive" : pct >= 50 ? "bg-accent" : "bg-amber";

  return (
    <div className="flex items-center gap-2.5">
      <div
        className="h-2 w-24 shrink-0 overflow-hidden rounded-full bg-subtle sm:w-28"
        aria-hidden="true"
        title={`Đáp ứng ${matchedCount}/${totalRequired} kỹ năng bắt buộc (${pct}%)`}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${fillClass}`}
          style={{ width: `${Math.max(matchedCount > 0 ? 8 : 0, pct)}%` }}
        />
      </div>
      <span className="text-xs font-semibold tabular-nums text-soft">
        <b className="text-ink">{matchedCount}</b>/{totalRequired} bắt buộc
      </span>
    </div>
  );
}

export function CandidateCard({
  candidate,
  rank,
  embeddingWeight = 40,
  editable,
  canManagePipeline = false,
  emailEnabled = false,
  deleteLabel = "Xóa ứng viên",
  focusedSkill = null,
  selectedForCompare = false,
  compareDisabled = false,
  onToggleCompare,
  onUpdated,
  onDeleted,
}: {
  candidate: Candidate;
  rank?: number;
  embeddingWeight?: number;
  editable: boolean;
  canManagePipeline?: boolean;
  emailEnabled?: boolean;
  deleteLabel?: string;
  focusedSkill?: string | null;
  selectedForCompare?: boolean;
  compareDisabled?: boolean;
  onToggleCompare?: (id: string) => void;
  onUpdated?: (updated: Candidate) => void;
  onDeleted: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [showAllSkills, setShowAllSkills] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const status: CandidateStatus = candidate.status ?? "new";

  const [pipelineOpen, setPipelineOpen] = useState(false);
  const [draftStatus, setDraftStatus] = useState<CandidateStatus>(status);
  const [draftNote, setDraftNote] = useState(candidate.recruiter_note ?? "");
  const [notifyEmail, setNotifyEmail] = useState(false);
  const [emailMessage, setEmailMessage] = useState("");
  const [pipelineBusy, setPipelineBusy] = useState(false);
  const [pipelineError, setPipelineError] = useState("");
  const [pipelineOk, setPipelineOk] = useState("");

  const [guideOpen, setGuideOpen] = useState(false);
  const [guideBusy, setGuideBusy] = useState(false);
  const [guideError, setGuideError] = useState("");
  const [copiedGuide, setCopiedGuide] = useState(false);
  const guide = candidate.interview_guide ?? null;
  const hasOverflowActions = canManagePipeline || editable;

  useEffect(() => {
    if (!menuOpen) return;
    function onDocClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const p = candidate.parsed;
  const m = candidate.match;
  const contactEmail = resolveCandidateEmail(candidate);
  const score = Math.round(m.final_score);
  const visual = scoreVisual(m.final_score);
  const rating = ratingOf(candidate);

  // Đưa kỹ năng đang được chọn trên Ống kính JD lên đầu danh sách để mắt HR bắt dính ngay
  const focusNorm = focusedSkill ? normalizeSkill(focusedSkill) : null;
  const sortFocusedFirst = (list: string[]) => {
    if (!focusNorm) return list;
    return [...list].sort((a, b) => {
      const aHit = normalizeSkill(a) === focusNorm ? 0 : 1;
      const bHit = normalizeSkill(b) === focusNorm ? 0 : 1;
      return aHit - bHit;
    });
  };

  const missingList = sortFocusedFirst(m.missing_required_skills);
  const matchedList = sortFocusedFirst(m.matched_skills);
  const totalReq = matchedList.length + missingList.length;

  const MISSING_LIMIT = 5;
  const MATCHED_LIMIT = 4;
  const visibleMissing = showAllSkills ? missingList : missingList.slice(0, MISSING_LIMIT);
  const hiddenMissingCount = missingList.length - visibleMissing.length;
  const visibleMatched = showAllSkills ? matchedList : matchedList.slice(0, MATCHED_LIMIT);
  const hiddenMatchedCount = matchedList.length - visibleMatched.length;

  async function handleConfirmDelete() {
    setBusy(true);
    setActionError("");
    try {
      await deleteCandidate(candidate.id);
      onDeleted(candidate.id);
    } catch (err) {
      setActionError(`Không xóa được hồ sơ: ${errorMessage(err)}`);
      setBusy(false);
      setConfirmDelete(false);
    }
  }

  async function onQuickStatusChange(nextStatus: CandidateStatus) {
    if (nextStatus === status) return;
    setActionError("");
    setPipelineError("");
    setPipelineOk("");
    if (
      emailEnabled &&
      (nextStatus === "shortlisted" ||
        nextStatus === "interview" ||
        nextStatus === "hired" ||
        nextStatus === "rejected")
    ) {
      const hasWarnings = (m.warnings?.length ?? 0) > 0;
      const alreadySent = candidate.last_notified_status === nextStatus;
      setDraftStatus(nextStatus);
      setDraftNote(candidate.recruiter_note ?? "");
      setNotifyEmail(
        (nextStatus === "shortlisted" || nextStatus === "interview") &&
          Boolean(contactEmail) &&
          !hasWarnings &&
          !alreadySent,
      );
      setPipelineOpen(true);
      return;
    }
    setPipelineBusy(true);
    try {
      const updated = await updateCandidate(candidate.id, { status: nextStatus });
      setDraftStatus(updated.status);
      onUpdated?.(updated);
    } catch (err) {
      setActionError(`Không cập nhật được trạng thái: ${errorMessage(err)}`);
    } finally {
      setPipelineBusy(false);
    }
  }

  async function onSavePipeline(e: FormEvent) {
    e.preventDefault();
    setPipelineBusy(true);
    setPipelineError("");
    setPipelineOk("");
    try {
      const updated = await updateCandidate(candidate.id, {
        status: draftStatus,
        recruiter_note: draftNote,
        notify_email: emailEnabled && notifyEmail,
        email_message: emailEnabled && notifyEmail ? emailMessage : undefined,
      });
      onUpdated?.(updated);
      setEmailMessage("");
      setNotifyEmail(false);
      setPipelineOk(
        emailEnabled && notifyEmail
          ? "Đã lưu trạng thái, ghi chú và gửi email cho ứng viên."
          : "Đã lưu trạng thái và ghi chú nội bộ.",
      );
    } catch (err) {
      setPipelineError(errorMessage(err));
    } finally {
      setPipelineBusy(false);
    }
  }

  function togglePipelineDrawer() {
    if (!pipelineOpen) {
      setDraftStatus(status);
      setDraftNote(candidate.recruiter_note ?? "");
      setNotifyEmail(false);
      setPipelineError("");
      setPipelineOk("");
    }
    setPipelineOpen((v) => !v);
  }

  async function runGenerateGuide() {
    setGuideBusy(true);
    setGuideError("");
    try {
      const updated = await generateInterviewGuide(candidate.id);
      onUpdated?.(updated);
    } catch (err) {
      setGuideError(errorMessage(err));
    } finally {
      setGuideBusy(false);
    }
  }

  function onClickInterviewGuide() {
    if (guideOpen) {
      setGuideOpen(false);
      return;
    }
    setGuideOpen(true);
    setGuideError("");
    if (!guide && !guideBusy) {
      void runGenerateGuide();
    }
  }

  async function onCopyGuide() {
    if (!guide) return;
    try {
      await navigator.clipboard.writeText(
        formatInterviewGuideText(p.full_name || candidate.filename, guide),
      );
      setCopiedGuide(true);
      setTimeout(() => setCopiedGuide(false), 2000);
    } catch {
      setGuideError("Trình duyệt không cho phép sao chép tự động.");
    }
  }

  return (
    <article
      data-testid="candidate-card"
      className={`surface-card surface-card-interactive border-l-3 px-4 py-3.5 sm:px-5 sm:py-4 ${visual.leftBar} ${
        selectedForCompare ? "border-accent! ring-2 ring-accent/20" : ""
      }`}
    >
      {actionError && (
        <Alert
          className="mb-3"
          action={
            <Button variant="secondary" small onClick={() => setActionError("")}>
              Đóng
            </Button>
          }
        >
          {actionError}
        </Alert>
      )}

      {/* DẢI HỒ SƠ QUÉT NHANH 4 CỘT (Desktop) / Xếp lớp gọn (Mobile) */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[96px_minmax(195px,1.1fr)_minmax(270px,1.85fr)_auto] lg:items-start lg:gap-4">
        {/* CỘT 1: Thứ hạng & Điểm phù hợp */}
        <div className="flex items-center justify-between gap-3 border-b border-line pb-2.5 lg:flex-col lg:items-start lg:justify-start lg:gap-1.5 lg:border-b-0 lg:pb-0">
          <div className="flex items-baseline gap-2 lg:flex-col lg:items-start lg:gap-1">
            {rank != null && rank > 0 && (
              <span
                className={`inline-flex items-center rounded-[6px] border px-1.5 py-0.5 text-[11px] font-bold tabular-nums leading-none ${
                  rank === 1
                    ? "border-accent/30 bg-accent-soft text-accent"
                    : "border-line bg-subtle text-soft"
                }`}
              >
                Hạng #{rank}
              </span>
            )}
            <div className="flex items-baseline gap-0.5" title={`Điểm tổng hợp: ${m.final_score.toFixed(1)}/100`}>
              <span className={`font-display text-2xl font-bold leading-none tabular-nums ${visual.numText}`}>
                {score}
              </span>
              <span className="text-xs font-medium tabular-nums text-muted">/100</span>
            </div>
          </div>

          <span className={`inline-flex items-center rounded-[6px] border px-2 py-0.5 text-[11px] font-semibold ${RATING_BADGE[rating]}`}>
            {m.recommendation || RATING_LABEL[rating]}
          </span>
          {(m.warnings?.length ?? 0) > 0 && (
            <span
              data-testid="candidate-warning-badge"
              title={m.warnings?.join("\n")}
              className="inline-flex items-center gap-1 rounded-[6px] border border-amber/40 bg-amber-soft px-2 py-0.5 text-xs font-semibold text-amber"
            >
              <svg
                className="h-3.5 w-3.5 shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
              <span>Cần kiểm tra</span>
            </span>
          )}
        </div>

        {/* CỘT 2: Thông tin ứng viên & Tóm tắt 2 dòng */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="break-words font-display text-[15px] font-bold leading-snug text-ink sm:text-base">
              {p.full_name || candidate.filename}
            </h3>
            <span
              data-testid="candidate-status-badge"
              className={`inline-flex items-center rounded-[6px] border px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGE[status]}`}
            >
              {!canManagePipeline && status === "new" ? "Đã nộp · Chờ duyệt" : CANDIDATE_STATUS_LABEL[status]}
            </span>
            {canManagePipeline && candidate.last_notified_status && (
              <span
                data-testid="candidate-emailed-badge"
                title={
                  candidate.last_notified_at
                    ? `Đã gửi email thông báo lúc ${new Date(candidate.last_notified_at).toLocaleString("vi-VN")}`
                    : "Đã gửi email thông báo"
                }
                className="inline-flex items-center gap-1 rounded-[6px] border border-positive/25 bg-positive-soft px-2 py-0.5 text-[11px] font-medium text-positive"
              >
                <svg className="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect width="20" height="16" x="2" y="4" rx="2" />
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                </svg>
                <span>Đã gửi mail {CANDIDATE_STATUS_LABEL[candidate.last_notified_status]}</span>
              </span>
            )}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-soft">
            {p.total_years_experience != null ? (
              <span className="font-semibold tabular-nums text-ink/85">{p.total_years_experience} năm KN</span>
            ) : (
              <span className="text-muted">Chưa rõ số năm KN</span>
            )}
            {p.location && <span>{p.location}</span>}
            {p.email && <span className="max-w-48 truncate">{p.email}</span>}
          </div>

          {m.explanation && !open && (
            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-soft">{m.explanation}</p>
          )}
        </div>

        {/* CỘT 3: Dải Khớp–Thiếu Kỹ Năng JD (Tâm điểm quét nhanh của HR) */}
        <div className="min-w-0 rounded-[10px] border border-line bg-subtle/40 px-3 py-2.5">
          {totalReq > 0 ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SkillCoverageBar matchedCount={matchedList.length} totalRequired={totalReq} />
                {(hiddenMissingCount > 0 || hiddenMatchedCount > 0 || showAllSkills) && (
                  <button
                    type="button"
                    onClick={() => setShowAllSkills((v) => !v)}
                    className="cursor-pointer text-[11px] font-semibold text-accent hover:underline"
                  >
                    {showAllSkills ? "Thu gọn kỹ năng" : "Xem đủ kỹ năng"}
                  </button>
                )}
              </div>

              {missingList.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-0.5 text-xs font-semibold text-danger">Thiếu:</span>
                  {visibleMissing.map((skill) => {
                    const isFocused = focusNorm !== null && normalizeSkill(skill) === focusNorm;
                    return (
                      <Chip
                        key={`miss-${skill}`}
                        tone="danger"
                        icon="missing"
                        className={isFocused ? "ring-2 ring-danger/40" : ""}
                      >
                        {skill}
                      </Chip>
                    );
                  })}
                  {hiddenMissingCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowAllSkills(true)}
                      className="inline-flex cursor-pointer items-center rounded-[6px] border border-danger/30 bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger hover:bg-danger/15"
                    >
                      +{hiddenMissingCount} kỹ năng thiếu
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <Chip tone="positive" icon="check">
                    Đáp ứng đủ {matchedList.length}/{totalReq} kỹ năng bắt buộc
                  </Chip>
                </div>
              )}

              {matchedList.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-0.5 text-xs font-medium text-soft">Đã có:</span>
                  {visibleMatched.map((skill) => {
                    const isFocused = focusNorm !== null && normalizeSkill(skill) === focusNorm;
                    return (
                      <Chip
                        key={`match-${skill}`}
                        tone={isFocused ? "positive" : "default"}
                        icon="check"
                        className={isFocused ? "font-semibold ring-2 ring-positive/35" : ""}
                      >
                        {skill}
                      </Chip>
                    );
                  })}
                  {hiddenMatchedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowAllSkills(true)}
                      className="inline-flex cursor-pointer items-center rounded-[6px] border border-line bg-card px-2 py-0.5 text-xs font-medium text-soft hover:border-line-strong hover:text-ink"
                    >
                      +{hiddenMatchedCount}
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-soft">
              {p.skills.length > 0
                ? `Kỹ năng trong CV: ${p.skills.slice(0, 6).join(", ")}${p.skills.length > 6 ? "…" : ""}`
                : "JD không đặt danh sách kỹ năng bắt buộc tách riêng."}
            </p>
          )}
        </div>

        {/* CỘT 4: Cụm thao tác tinh gọn 1 hàng + menu ⋯ cho tác vụ phụ */}
        <div className="flex flex-wrap items-center gap-1.5 lg:flex-nowrap lg:justify-end">
          {canManagePipeline && (
            <select
              aria-label="Trạng thái tuyển dụng"
              value={status}
              disabled={pipelineBusy}
              onChange={(e) => onQuickStatusChange(e.target.value as CandidateStatus)}
              className={`${selectBaseClass} h-8.5! w-auto! rounded-[8px]! py-1! pr-7.5! pl-2.5! text-xs! font-semibold`}
            >
              {CANDIDATE_STATUS_ORDER.map((st) => (
                <option key={st} value={st}>
                  {CANDIDATE_STATUS_LABEL[st]}
                </option>
              ))}
            </select>
          )}

          {onToggleCompare && (
            <button
              type="button"
              disabled={!selectedForCompare && compareDisabled}
              title={
                !selectedForCompare && compareDisabled
                  ? "Chỉ so sánh tối đa 3 hồ sơ cùng lúc"
                  : "Chọn hồ sơ này để đặt cạnh nhau đối chiếu"
              }
              onClick={() => onToggleCompare(candidate.id)}
              className={`inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1 rounded-[8px] border px-2.5 text-xs font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${
                selectedForCompare
                  ? "border-accent bg-accent-soft text-accent"
                  : "border-line bg-field text-ink hover:border-line-strong hover:bg-subtle"
              }`}
            >
              {selectedForCompare ? (
                <>
                  <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  <span>Đã chọn</span>
                </>
              ) : (
                <span>So sánh</span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className={`inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1 rounded-[8px] border px-2.5 text-xs font-semibold transition-colors duration-150 ${
              open
                ? "border-accent/30 bg-accent-soft text-accent"
                : "border-line bg-field text-ink hover:border-line-strong hover:bg-subtle"
            }`}
          >
            <span>{open ? "Thu gọn" : "Chi tiết"}</span>
            <svg
              className={`h-3.5 w-3.5 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>

          {hasOverflowActions && (
            <div className="relative shrink-0" ref={menuRef}>
              <button
                type="button"
                aria-label="Thêm thao tác cho ứng viên"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
                className={`relative inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-[8px] border transition-colors duration-150 ${
                  menuOpen
                    ? "border-accent/35 bg-accent-soft text-accent"
                    : "border-line bg-field text-soft hover:border-line-strong hover:bg-subtle hover:text-ink"
                }`}
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <circle cx="5" cy="12" r="1.6" />
                  <circle cx="12" cy="12" r="1.6" />
                  <circle cx="19" cy="12" r="1.6" />
                </svg>
                {(guide || candidate.recruiter_note) && (
                  <span
                    aria-hidden="true"
                    className={`absolute top-1.5 right-1.5 h-1.75 w-1.75 rounded-full ring-2 ring-card ${
                      candidate.recruiter_note ? "bg-amber" : "bg-positive"
                    }`}
                  />
                )}
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="overlay-glass absolute right-0 z-30 mt-1.5 w-48 animate-fade-up rounded-[12px] border p-1.5"
                >
                  {canManagePipeline && (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="interview-guide-btn"
                        onClick={() => {
                          setMenuOpen(false);
                          onClickInterviewGuide();
                        }}
                        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[8px] px-2.5 py-2 text-left text-xs font-medium text-ink transition-colors hover:bg-subtle"
                      >
                        <span className="inline-flex items-center gap-2">
                          <svg className="h-3.5 w-3.5 text-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                            <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                            <line x1="12" y1="17" x2="12.01" y2="17" />
                          </svg>
                          <span>{guide ? "Câu hỏi PV" : "Tạo câu hỏi PV"}</span>
                        </span>
                        {guide && (
                          <span className="rounded-full bg-positive-soft px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-positive">
                            {guide.questions.length}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          togglePipelineDrawer();
                        }}
                        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[8px] px-2.5 py-2 text-left text-xs font-medium text-ink transition-colors hover:bg-subtle"
                      >
                        <span className="inline-flex items-center gap-2">
                          <svg className="h-3.5 w-3.5 text-amber" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M12 20h9" />
                            <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                          </svg>
                          <span>{emailEnabled ? "Ghi chú & Mail" : "Ghi chú nội bộ"}</span>
                        </span>
                        {candidate.recruiter_note && (
                          <span className="h-1.75 w-1.75 rounded-full bg-amber" aria-hidden="true" />
                        )}
                      </button>
                    </>
                  )}

                  {editable && !confirmDelete && (
                    <>
                      {canManagePipeline && <div className="my-1 border-t border-line" />}
                      <button
                        type="button"
                        role="menuitem"
                        aria-label={`${deleteLabel} ${p.full_name || candidate.filename}`}
                        onClick={() => {
                          setMenuOpen(false);
                          setConfirmDelete(true);
                        }}
                        className="flex w-full cursor-pointer items-center gap-2 rounded-[8px] px-2.5 py-2 text-left text-xs font-medium text-danger transition-colors hover:bg-danger-soft"
                      >
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M3 6h18" />
                          <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                          <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                        </svg>
                        <span>{deleteLabel}</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {editable && confirmDelete && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-[10px] border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-xs">
          <span className="font-medium text-danger">
            Bạn chắc chắn muốn <b>{deleteLabel.toLowerCase()}</b> hồ sơ &ldquo;{p.full_name || candidate.filename}&rdquo;?
          </span>
          <div className="flex items-center gap-2">
            <Button variant="secondary" small onClick={() => setConfirmDelete(false)} disabled={busy}>
              Hủy
            </Button>
            <Button variant="danger" small onClick={handleConfirmDelete} loading={busy}>
              {deleteLabel}
            </Button>
          </div>
        </div>
      )}

      {canManagePipeline && candidate.recruiter_note && !pipelineOpen && (
        <div className="mt-3 flex items-start justify-between gap-3 rounded-[10px] border border-amber/30 bg-amber-soft px-3.5 py-2 text-xs leading-relaxed">
          <div className="min-w-0">
            <span className="font-semibold text-amber">Ghi chú HR: </span>
            <span className="whitespace-pre-line text-ink">{candidate.recruiter_note}</span>
          </div>
          <button
            type="button"
            onClick={togglePipelineDrawer}
            className="shrink-0 cursor-pointer font-semibold text-amber hover:underline"
          >
            Sửa
          </button>
        </div>
      )}

      {canManagePipeline && pipelineOpen && (
        <CandidatePipelineDrawer
          candidateId={candidate.id}
          candidateEmail={contactEmail}
          lastNotifiedStatus={candidate.last_notified_status ?? null}
          emailEnabled={emailEnabled}
          draftStatus={draftStatus}
          draftNote={draftNote}
          notifyEmail={notifyEmail}
          emailMessage={emailMessage}
          busy={pipelineBusy}
          error={pipelineError}
          ok={pipelineOk}
          onChangeStatus={setDraftStatus}
          onChangeNote={setDraftNote}
          onChangeNotifyEmail={setNotifyEmail}
          onChangeEmailMessage={setEmailMessage}
          onSubmit={onSavePipeline}
          onClose={() => setPipelineOpen(false)}
        />
      )}

      {canManagePipeline && guideOpen && (
        <CandidateInterviewDrawer
          guide={guide}
          busy={guideBusy}
          error={guideError}
          copied={copiedGuide}
          onCopy={onCopyGuide}
          onRegenerate={runGenerateGuide}
          onClose={() => setGuideOpen(false)}
        />
      )}

      {open && (
        <CandidateDetailPanel
          candidate={candidate}
          embeddingWeight={embeddingWeight}
          editable={editable}
          confirmDelete={confirmDelete}
          deleteLabel={deleteLabel}
          onRequestDelete={() => setConfirmDelete(true)}
        />
      )}
    </article>
  );
}
