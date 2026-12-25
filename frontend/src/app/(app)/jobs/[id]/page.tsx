"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { canModifyCandidate, canModifyJob, canUploadCv, useAuth } from "@/lib/auth";
import { ApiError } from "@/lib/api";
import {
  autoTriageCandidates,
  CANDIDATE_STATUS_LABEL,
  CANDIDATE_STATUS_ORDER,
  DEFAULT_EMBEDDING_WEIGHT,
  deleteJob,
  downloadCandidatesCsv,
  errorMessage,
  getJob,
  listCandidates,
  ratingOf,
  recomputeCandidateWithWeight,
  updateJobWeights,
  type Rating,
} from "@/lib/jobs";
import type { Candidate, CandidateStatus, Job } from "@/lib/types";
import { Alert, Button, ButtonLink, SearchInput, SelectField } from "@/components/ui";
import { EmptyState } from "@/components/jobs/bits";
import { CandidateCard } from "@/components/jobs/CandidateCard";
import { CandidateCompareModal } from "@/components/jobs/CandidateCompareModal";
import { TalentPoolModal } from "@/components/jobs/TalentPoolModal";
import {
  AutoTriagePanel,
  classifyTriageEmailCandidate,
  JdSkillLens,
  LedgerStat,
  ScoringWeightsPanel,
  type SkillCoverageItem,
  type SkillLensMode,
} from "@/components/jobs/CandidateBatchPanels";
import { CvUpload, JobDetailSkeleton, JobHeader } from "@/components/jobs/JobHeader";

type SortKey = "score_desc" | "score_asc" | "exp_desc" | "newest";
type RatingFilter = "all" | "fit_group" | Exclude<Rating, "unknown">;
type StatusFilter = "all" | "pipeline_active" | CandidateStatus;

function normalizeSkill(s: string): string {
  return s.trim().toLowerCase();
}

function candidateHasMatchedSkill(c: Candidate, skillNorm: string): boolean {
  return c.match.matched_skills.some((s) => normalizeSkill(s) === skillNorm);
}

function candidateIsMissingSkill(c: Candidate, skillNorm: string): boolean {
  if (c.match.missing_required_skills.some((s) => normalizeSkill(s) === skillNorm)) return true;
  return !candidateHasMatchedSkill(c, skillNorm);
}

export default function JobDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();

  const [job, setJob] = useState<Job | null>(null);
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deletingJob, setDeletingJob] = useState(false);
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const [j, c] = await Promise.all([getJob(id), listCandidates(id)]);
      setJob(j);
      setCandidates(c);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setNotFound(true);
      else setLoadError(errorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- tải dữ liệu khi đổi vị trí
    load();
  }, [load]);

  if (notFound) {
    return (
      <div className="mx-auto max-w-3xl animate-fade-up">
        <EmptyState
          title="Không tìm thấy vị trí tuyển dụng"
          action={
            <ButtonLink href="/jobs" variant="secondary">
              Về danh sách vị trí
            </ButtonLink>
          }
        >
          Vị trí này không tồn tại hoặc đã bị xóa khỏi hệ thống.
        </EmptyState>
      </div>
    );
  }

  if (!job || !candidates) {
    return loadError ? (
      <div className="mx-auto max-w-3xl animate-fade-up">
        <Alert
          action={
            <Button variant="secondary" small onClick={load}>
              Thử lại
            </Button>
          }
        >
          {loadError}
        </Alert>
      </div>
    ) : (
      <JobDetailSkeleton />
    );
  }

  const editable = canModifyJob(user, job);

  async function onDeleteJob() {
    if (!job) return;
    setDeletingJob(true);
    setDeleteError("");
    try {
      await deleteJob(job.id);
      router.replace("/jobs");
    } catch (err) {
      setDeleteError(`Không xóa được vị trí: ${errorMessage(err)}`);
      setDeletingJob(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl animate-fade-up" data-testid="job-detail-page">
      <Link
        href="/jobs"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-soft transition-colors hover:text-accent"
      >
        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m15 18-6-6 6-6" />
        </svg>
        <span>Vị trí tuyển dụng</span>
      </Link>

      {deleteError && (
        <div className="mt-3">
          <Alert>{deleteError}</Alert>
        </div>
      )}

      <JobHeader
        job={job}
        editable={editable}
        deleting={deletingJob}
        onConfirmDelete={onDeleteJob}
      />

      <div className="mt-4">
        {canUploadCv(user) && (
          <CvUpload
            jobId={job.id}
            recruiterMode={editable}
            onUploaded={(added) => {
              setCandidates((prev) => [...added, ...(prev ?? [])]);
              setJob((j) => (j ? { ...j, candidate_count: j.candidate_count + added.length } : j));
            }}
          />
        )}
        {!editable && (
          <p className="mt-2 text-xs leading-relaxed text-soft">
            Hồ sơ bạn nộp chỉ hiển thị cho bạn, nhà tuyển dụng phụ trách vị trí này và quản trị viên. Bạn có thể rút hồ sơ bất cứ lúc nào.
          </p>
        )}
      </div>

      <CandidateSection
        job={job}
        candidates={candidates}
        onJobUpdated={setJob}
        onReplaced={setCandidates}
        onUpdated={(updated) => {
          setCandidates((prev) => (prev ?? []).map((c) => (c.id === updated.id ? updated : c)));
        }}
        onDeleted={(cid) => {
          setCandidates((prev) => (prev ?? []).filter((c) => c.id !== cid));
          setJob((j) => (j ? { ...j, candidate_count: Math.max(0, j.candidate_count - 1) } : j));
        }}
      />
    </div>
  );
}

function CandidateSection({
  job,
  candidates,
  onJobUpdated,
  onReplaced,
  onUpdated,
  onDeleted,
}: {
  job: Job;
  candidates: Candidate[];
  onJobUpdated: (nextJob: Job) => void;
  onReplaced: (next: Candidate[]) => void;
  onUpdated: (updated: Candidate) => void;
  onDeleted: (id: string) => void;
}) {
  const { user, config } = useAuth();
  const recruiterMode = canModifyJob(user, job);
  const [query, setQuery] = useState("");
  const [rating, setRating] = useState<RatingFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sort, setSort] = useState<SortKey>("score_desc");
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showCompare, setShowCompare] = useState(false);
  const [showTalentPool, setShowTalentPool] = useState(false);

  const [lensSkill, setLensSkill] = useState<string | null>(null);
  const [lensMode, setLensMode] = useState<SkillLensMode>("missing");
  const [expandAllLensSkills, setExpandAllLensSkills] = useState(false);

  const savedWeight = job.embedding_weight ?? DEFAULT_EMBEDDING_WEIGHT;
  const [weightsOpen, setWeightsOpen] = useState(false);
  const [draftWeightOverride, setDraftWeightOverride] = useState<number | null>(null);
  const [weightsBusy, setWeightsBusy] = useState(false);
  const [weightsError, setWeightsError] = useState("");

  const draftWeight = draftWeightOverride ?? savedWeight;
  const activeWeight = recruiterMode && weightsOpen ? draftWeight : savedWeight;
  const isWeightDirty = activeWeight !== savedWeight;

  const effectiveCandidates = useMemo(
    () =>
      activeWeight === savedWeight
        ? candidates
        : candidates.map((c) => recomputeCandidateWithWeight(c, activeWeight)),
    [candidates, activeWeight, savedWeight],
  );

  const [triageOpen, setTriageOpen] = useState(false);
  const [enableShortlist, setEnableShortlist] = useState(true);
  const [shortlistFrom, setShortlistFrom] = useState(75);
  const [enableReject, setEnableReject] = useState(true);
  const [rejectBelow, setRejectBelow] = useState(50);
  const [notifyShortlist, setNotifyShortlist] = useState(false);
  const [includeExistingShortlist, setIncludeExistingShortlist] = useState(false);
  const [notifyReject, setNotifyReject] = useState(false);
  const [shortlistEmailMessage, setShortlistEmailMessage] = useState("");
  const [rejectEmailMessage, setRejectEmailMessage] = useState("");
  const [manualEmailOverrides, setManualEmailOverrides] = useState<Record<string, boolean>>({});
  const [triageBusy, setTriageBusy] = useState(false);
  const [triageError, setTriageError] = useState("");
  const [triageNotice, setTriageNotice] = useState("");
  const [triageWarn, setTriageWarn] = useState("");

  const selectedForCompare = useMemo(
    () =>
      compareIds
        .map((id) => effectiveCandidates.find((c) => c.id === id))
        .filter((c): c is Candidate => !!c),
    [compareIds, effectiveCandidates],
  );
  const selectedIdSet = useMemo(() => new Set(selectedForCompare.map((c) => c.id)), [selectedForCompare]);
  const canCompare = effectiveCandidates.length >= 2;

  function toggleCompare(id: string) {
    setCompareIds((prev) => {
      const valid = prev.filter((x) => effectiveCandidates.some((c) => c.id === x));
      if (valid.includes(id)) return valid.filter((x) => x !== id);
      if (valid.length >= 3) return valid;
      return [...valid, id];
    });
  }

  const stats = useMemo(() => {
    const r = effectiveCandidates.map(ratingOf);
    const shortlisted = effectiveCandidates.filter(
      (c) => c.status === "shortlisted" || c.status === "interview" || c.status === "hired",
    ).length;
    return {
      total: effectiveCandidates.length,
      good: r.filter((x) => x === "very_good" || x === "good").length,
      shortlisted,
      consider: r.filter((x) => x === "consider").length,
      notGood: r.filter((x) => x === "not_good").length,
    };
  }, [effectiveCandidates]);

  const jdSkillCoverage = useMemo<SkillCoverageItem[]>(() => {
    const reqs = job.parsed.required_skills;
    if (!reqs.length || !effectiveCandidates.length) return [];
    return reqs.map((skill) => {
      const norm = normalizeSkill(skill);
      let matched = 0;
      let missing = 0;
      for (const c of effectiveCandidates) {
        if (candidateHasMatchedSkill(c, norm)) matched += 1;
        else missing += 1;
      }
      return { skill, norm, matched, missing, total: effectiveCandidates.length };
    });
  }, [job.parsed.required_skills, effectiveCandidates]);

  const savedRankOf = useMemo(() => {
    const sorted = [...candidates].sort((a, b) => b.match.final_score - a.match.final_score);
    return new Map(sorted.map((c, i) => [c.id, i + 1]));
  }, [candidates]);

  const rankOf = useMemo(() => {
    const sorted = [...effectiveCandidates].sort((a, b) => b.match.final_score - a.match.final_score);
    return new Map(sorted.map((c, i) => [c.id, i + 1]));
  }, [effectiveCandidates]);

  const rankChangedCount = useMemo(() => {
    if (!isWeightDirty) return 0;
    let changed = 0;
    for (const c of effectiveCandidates) {
      if (rankOf.get(c.id) !== savedRankOf.get(c.id)) changed += 1;
    }
    return changed;
  }, [isWeightDirty, effectiveCandidates, rankOf, savedRankOf]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const lensNorm = lensSkill ? normalizeSkill(lensSkill) : null;
    const list = effectiveCandidates.filter((c) => {
      const cRating = ratingOf(c);
      if (rating === "fit_group") {
        if (cRating !== "very_good" && cRating !== "good") return false;
      } else if (rating !== "all" && cRating !== rating) {
        return false;
      }

      const cStatus = c.status ?? "new";
      if (statusFilter === "pipeline_active") {
        if (cStatus !== "shortlisted" && cStatus !== "interview" && cStatus !== "hired") return false;
      } else if (statusFilter !== "all" && cStatus !== statusFilter) {
        return false;
      }
      if (lensNorm) {
        if (lensMode === "missing" && !candidateIsMissingSkill(c, lensNorm)) return false;
        if (lensMode === "matched" && !candidateHasMatchedSkill(c, lensNorm)) return false;
      }
      if (!q) return true;
      return [c.parsed.full_name, c.parsed.email, c.filename, c.recruiter_note, ...c.parsed.skills]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
    const time = (c: Candidate) => new Date(c.created_at).getTime() || 0;
    list.sort((a, b) => {
      switch (sort) {
        case "score_asc":
          return a.match.final_score - b.match.final_score;
        case "exp_desc":
          return (b.parsed.total_years_experience ?? 0) - (a.parsed.total_years_experience ?? 0);
        case "newest":
          return time(b) - time(a);
        default:
          return b.match.final_score - a.match.final_score;
      }
    });
    return list;
  }, [effectiveCandidates, query, rating, statusFilter, sort, lensSkill, lensMode]);

  const hasFilters = query.trim().length > 0 || rating !== "all" || statusFilter !== "all" || lensSkill !== null;

  function resetAllFilters() {
    setQuery("");
    setRating("all");
    setStatusFilter("all");
    setLensSkill(null);
  }

  const newCandidates = useMemo(
    () => effectiveCandidates.filter((c) => (c.status ?? "new") === "new"),
    [effectiveCandidates],
  );
  const shortlistPreviewCandidates = useMemo(
    () =>
      enableShortlist
        ? newCandidates.filter((c) => c.match.final_score >= shortlistFrom)
        : [],
    [enableShortlist, newCandidates, shortlistFrom],
  );
  const rejectPreviewCandidates = useMemo(
    () =>
      enableReject
        ? newCandidates.filter(
            (c) =>
              (!enableShortlist || c.match.final_score < shortlistFrom) &&
              c.match.final_score < rejectBelow,
          )
        : [],
    [enableReject, enableShortlist, newCandidates, rejectBelow, shortlistFrom],
  );
  const existingUnnotifiedShortlistCandidates = useMemo(
    () =>
      effectiveCandidates.filter(
        (c) => c.status === "shortlisted" && c.last_notified_status !== "shortlisted",
      ),
    [effectiveCandidates],
  );
  const previewShortlistCount = shortlistPreviewCandidates.length;
  const previewRejectCount = rejectPreviewCandidates.length;
  const emailEnabled = !!config?.email_enabled;
  const selectedEmailIds = useMemo(() => {
    if (!emailEnabled) return [];
    const ids: string[] = [];
    const addEligible = (list: Candidate[], targetStatus: "shortlisted" | "rejected") => {
      for (const c of list) {
        const { group } = classifyTriageEmailCandidate(c, targetStatus);
        if (group === "blocked") continue;
        if (manualEmailOverrides[c.id] ?? group === "ready") {
          ids.push(c.id);
        }
      }
    };
    if (notifyShortlist) {
      if (enableShortlist) addEligible(shortlistPreviewCandidates, "shortlisted");
      if (includeExistingShortlist) addEligible(existingUnnotifiedShortlistCandidates, "shortlisted");
    }
    if (notifyReject && enableReject) {
      addEligible(rejectPreviewCandidates, "rejected");
    }
    return ids;
  }, [
    emailEnabled,
    enableReject,
    enableShortlist,
    existingUnnotifiedShortlistCandidates,
    includeExistingShortlist,
    manualEmailOverrides,
    notifyReject,
    notifyShortlist,
    rejectPreviewCandidates,
    shortlistPreviewCandidates,
  ]);

  async function runAutoTriage() {
    setTriageBusy(true);
    setTriageError("");
    setTriageNotice("");
    setTriageWarn("");
    try {
      const sendingEmails = emailEnabled && (notifyShortlist || notifyReject);
      const res = await autoTriageCandidates(job.id, {
        shortlist_from: enableShortlist ? shortlistFrom : null,
        reject_below: enableReject ? rejectBelow : null,
        notify_shortlist: emailEnabled && notifyShortlist,
        notify_reject: emailEnabled && notifyReject,
        include_existing_shortlist: emailEnabled && notifyShortlist && includeExistingShortlist,
        notify_candidate_ids: sendingEmails ? selectedEmailIds : undefined,
        shortlist_email_message:
          emailEnabled && notifyShortlist ? shortlistEmailMessage : undefined,
        reject_email_message: emailEnabled && notifyReject ? rejectEmailMessage : undefined,
      });
      onReplaced(res.candidates);
      setTriageOpen(false);
      setManualEmailOverrides({});

      const summaryParts: string[] = [];
      if (res.shortlisted_count > 0 || res.rejected_count > 0) {
        summaryParts.push(
          `Đã phân loại: ${res.shortlisted_count} hồ sơ vào Shortlist, ${res.rejected_count} hồ sơ sang Từ chối`,
        );
      }
      const sentShortlist = res.emailed_shortlist_count ?? 0;
      const sentReject = res.emailed_reject_count ?? 0;
      if (sentShortlist > 0) summaryParts.push(`đã gửi ${sentShortlist} email Shortlist`);
      if (sentReject > 0) summaryParts.push(`đã gửi ${sentReject} email Từ chối`);
      if ((res.skipped_no_email_count ?? 0) > 0) {
        summaryParts.push(`${res.skipped_no_email_count} hồ sơ thiếu email`);
      }
      setTriageNotice(
        summaryParts.length > 0 ? `${summaryParts.join(" · ")}.` : "Đã hoàn tất sàng lọc nhanh.",
      );

      const failures = res.email_failures ?? [];
      if (failures.length > 0) {
        const failedNames = failures.map((f) => `${f.candidate_name} (${f.email})`).join(", ");
        setTriageWarn(
          `Có ${failures.length} email chưa gửi được: ${failedNames}. Trạng thái hồ sơ vẫn được giữ nguyên để bạn gửi lại sau.`,
        );
      }
    } catch (err) {
      setTriageError(errorMessage(err));
    } finally {
      setTriageBusy(false);
    }
  }

  async function saveScoringWeights() {
    setWeightsBusy(true);
    setWeightsError("");
    setTriageNotice("");
    try {
      const res = await updateJobWeights(job.id, draftWeight);
      onJobUpdated(res.job);
      onReplaced(res.candidates);
      setDraftWeightOverride(null);
      setWeightsOpen(false);
      const saved = res.job.embedding_weight ?? draftWeight;
      setTriageNotice(
        `Đã cập nhật tỷ lệ chấm điểm: ${saved}% Kỹ năng & Ngữ nghĩa · ${100 - saved}% Đánh giá Kinh nghiệm AI.`,
      );
    } catch (err) {
      setWeightsError(errorMessage(err));
    } finally {
      setWeightsBusy(false);
    }
  }

  return (
    <section className="mt-7" data-testid="candidate-section">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-lg font-bold tracking-tight text-ink sm:text-xl">
            {recruiterMode ? "Bảng xếp hạng & rà soát lỗ hổng kỹ năng" : "Hồ sơ CV bạn đã nộp"}
          </h2>
          {candidates.length > 0 && (
            <span className="rounded-[6px] border border-line bg-subtle px-2 py-0.5 text-xs font-semibold tabular-nums text-soft">
              {candidates.length} hồ sơ
            </span>
          )}
        </div>
        {recruiterMode && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={weightsOpen ? "primary" : "secondary"}
              small
              data-testid="scoring-weights-btn"
              onClick={() => {
                setWeightsError("");
                setDraftWeightOverride(null);
                setWeightsOpen((v) => !v);
              }}
            >
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.85"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <line x1="4" y1="21" x2="4" y2="14" />
                <line x1="4" y1="10" x2="4" y2="3" />
                <line x1="12" y1="21" x2="12" y2="12" />
                <line x1="12" y1="8" x2="12" y2="3" />
                <line x1="20" y1="21" x2="20" y2="16" />
                <line x1="20" y1="12" x2="20" y2="3" />
                <line x1="1" y1="14" x2="7" y2="14" />
                <line x1="9" y1="8" x2="15" y2="8" />
                <line x1="17" y1="16" x2="23" y2="16" />
              </svg>
              <span className="tabular-nums">
                Tỷ lệ chấm ({activeWeight}/{100 - activeWeight})
              </span>
            </Button>

            {candidates.length > 0 && (
              <>
                <Button
                  type="button"
                  variant={triageOpen ? "primary" : "secondary"}
                  small
                  data-testid="auto-triage-btn"
                  onClick={() => {
                    setTriageError("");
                    setTriageOpen((v) => !v);
                  }}
                >
                  <svg
                    className="h-3.5 w-3.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.85"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                  </svg>
                  <span>
                    Sàng lọc nhanh{newCandidates.length > 0 ? ` (${newCandidates.length} mới)` : ""}
                  </span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  small
                  data-testid="export-csv-btn"
                  disabled={visible.length === 0}
                  onClick={() => downloadCandidatesCsv(job, visible, rankOf, activeWeight)}
                >
                  <svg
                    className="h-3.5 w-3.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.85"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                  </svg>
                  <span>{hasFilters ? `Xuất CSV (${visible.length})` : "Xuất CSV"}</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  small
                  data-testid="talent-pool-btn"
                  onClick={() => setShowTalentPool(true)}
                >
                  Gợi ý Talent Pool
                </Button>
              </>
            )}
          </div>
        )}
      </div>

      {triageNotice && (
        <div className="mt-3.5">
          <Alert kind="ok">{triageNotice}</Alert>
        </div>
      )}

      {triageWarn && (
        <div className="mt-2.5">
          <Alert kind="warn">{triageWarn}</Alert>
        </div>
      )}

      {recruiterMode && weightsOpen && (
        <ScoringWeightsPanel
          draftWeight={draftWeight}
          savedWeight={savedWeight}
          isWeightDirty={isWeightDirty}
          candidatesCount={candidates.length}
          rankChangedCount={rankChangedCount}
          busy={weightsBusy}
          error={weightsError}
          onChangeDraftWeight={setDraftWeightOverride}
          onRevert={() => setDraftWeightOverride(null)}
          onClose={() => {
            setDraftWeightOverride(null);
            setWeightsOpen(false);
          }}
          onSave={saveScoringWeights}
        />
      )}

      {recruiterMode && triageOpen && (
        <AutoTriagePanel
          newCandidatesCount={newCandidates.length}
          emailEnabled={emailEnabled}
          enableShortlist={enableShortlist}
          shortlistFrom={shortlistFrom}
          enableReject={enableReject}
          rejectBelow={rejectBelow}
          previewShortlistCount={previewShortlistCount}
          previewRejectCount={previewRejectCount}
          shortlistCandidates={shortlistPreviewCandidates}
          existingUnnotifiedShortlistCandidates={existingUnnotifiedShortlistCandidates}
          rejectCandidates={rejectPreviewCandidates}
          notifyShortlist={notifyShortlist}
          includeExistingShortlist={includeExistingShortlist}
          notifyReject={notifyReject}
          shortlistEmailMessage={shortlistEmailMessage}
          rejectEmailMessage={rejectEmailMessage}
          manualEmailOverrides={manualEmailOverrides}
          busy={triageBusy}
          error={triageError}
          onChangeEnableShortlist={setEnableShortlist}
          onChangeShortlistFrom={setShortlistFrom}
          onChangeEnableReject={setEnableReject}
          onChangeRejectBelow={setRejectBelow}
          onChangeNotifyShortlist={setNotifyShortlist}
          onChangeIncludeExistingShortlist={setIncludeExistingShortlist}
          onChangeNotifyReject={setNotifyReject}
          onChangeShortlistEmailMessage={setShortlistEmailMessage}
          onChangeRejectEmailMessage={setRejectEmailMessage}
          onToggleCandidateEmail={(cid, checked) =>
            setManualEmailOverrides((prev) => ({ ...prev, [cid]: checked }))
          }
          onResetEmailOverrides={() => setManualEmailOverrides({})}
          onClose={() => setTriageOpen(false)}
          onApply={runAutoTriage}
        />
      )}

      {candidates.length === 0 ? (
        <div className="mt-4">
          <EmptyState title={recruiterMode ? "Chưa có hồ sơ ứng viên nào" : "Bạn chưa nộp CV cho vị trí này"}>
            {canUploadCv(user)
              ? recruiterMode
                ? "Kéo thả hoặc chọn các tệp CV ứng viên ở khung phía trên để bắt đầu chấm điểm và rà soát lỗ hổng kỹ năng."
                : "Tải CV của bạn lên ở khung phía trên để ứng tuyển và xem phân tích mức độ phù hợp."
              : "Hiện chưa có CV nào được tải lên cho vị trí này."}
          </EmptyState>
        </div>
      ) : (
        <>
          {recruiterMode && (
            <div className="surface-card mt-3.5 grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-5">
              <LedgerStat
                label="Tổng hồ sơ"
                value={stats.total}
                tone="text-ink"
                active={!hasFilters}
                onClick={resetAllFilters}
              />
              <LedgerStat
                label="Phù hợp / Rất tốt"
                value={stats.good}
                tone="text-positive"
                active={rating === "fit_group" || rating === "good" || rating === "very_good"}
                onClick={() =>
                  setRating((r) => (r === "fit_group" || r === "good" || r === "very_good" ? "all" : "fit_group"))
                }
              />
              <LedgerStat
                label="Shortlist & PV"
                value={stats.shortlisted}
                tone="text-accent"
                active={
                  statusFilter === "pipeline_active" ||
                  statusFilter === "shortlisted" ||
                  statusFilter === "interview" ||
                  statusFilter === "hired"
                }
                onClick={() =>
                  setStatusFilter((s) =>
                    s === "pipeline_active" || s === "shortlisted" || s === "interview" || s === "hired"
                      ? "all"
                      : "pipeline_active",
                  )
                }
              />
              <LedgerStat
                label="Cần cân nhắc"
                value={stats.consider}
                tone="text-amber"
                active={rating === "consider"}
                onClick={() => setRating((r) => (r === "consider" ? "all" : "consider"))}
              />
              <LedgerStat
                label="Chưa phù hợp"
                value={stats.notGood}
                tone="text-danger"
                active={rating === "not_good"}
                onClick={() => setRating((r) => (r === "not_good" ? "all" : "not_good"))}
                className="col-span-2 sm:col-span-1"
              />
            </div>
          )}

          {recruiterMode && jdSkillCoverage.length > 0 && (
            <JdSkillLens
              coverage={jdSkillCoverage}
              lensSkill={lensSkill}
              lensMode={lensMode}
              expandAll={expandAllLensSkills}
              onToggleExpandAll={() => setExpandAllLensSkills((v) => !v)}
              onSelectSkill={(skill, defaultMode) => {
                setLensSkill(skill);
                if (defaultMode) setLensMode(defaultMode);
              }}
              onChangeMode={setLensMode}
            />
          )}

          {(recruiterMode || candidates.length > 1) && (
            <>
              <div className="sticky top-14 z-20 mt-3 flex flex-col gap-2.5 rounded-[12px] border border-line bg-panel/95 p-2.5 backdrop-blur-sm sm:flex-row sm:flex-wrap sm:items-center md:top-3">
                <SearchInput
                  value={query}
                  onChange={setQuery}
                  placeholder="Tìm tên ứng viên, email, kỹ năng, ghi chú…"
                  ariaLabel="Tìm ứng viên"
                  className="min-w-0 flex-1"
                />
                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                  {recruiterMode && (
                    <SelectField
                      className="h-9.5! w-full text-xs! sm:w-40"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                      aria-label="Lọc trạng thái quy trình"
                    >
                      <option value="all">Mọi trạng thái</option>
                      <option value="pipeline_active">Shortlist / PV / Đạt</option>
                      {CANDIDATE_STATUS_ORDER.map((st) => (
                        <option key={st} value={st}>
                          {CANDIDATE_STATUS_LABEL[st]}
                        </option>
                      ))}
                    </SelectField>
                  )}
                  <SelectField
                    className="h-9.5! w-full text-xs! sm:w-38"
                    value={rating}
                    onChange={(e) => setRating(e.target.value as RatingFilter)}
                    aria-label="Lọc mức độ phù hợp"
                  >
                    <option value="all">Mọi mức độ</option>
                    <option value="fit_group">Phù hợp & Rất phù hợp</option>
                    <option value="very_good">Rất phù hợp</option>
                    <option value="good">Phù hợp</option>
                    <option value="consider">Cân nhắc</option>
                    <option value="not_good">Chưa phù hợp</option>
                  </SelectField>
                  <SelectField
                    className="col-span-2 h-9.5! w-full text-xs! sm:col-span-1 sm:w-48"
                    value={sort}
                    onChange={(e) => setSort(e.target.value as SortKey)}
                    aria-label="Sắp xếp"
                  >
                    <option value="score_desc">Điểm: Cao xuống thấp</option>
                    <option value="score_asc">Điểm: Thấp lên cao</option>
                    <option value="exp_desc">Kinh nghiệm: Nhiều nhất</option>
                    <option value="newest">Thời gian nộp: Mới nhất</option>
                  </SelectField>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-soft">
                <span>
                  Hiển thị <b className="tabular-nums text-ink">{visible.length}</b>/{candidates.length} hồ sơ
                  {lensSkill && (
                    <>
                      {" "}
                      · Lọc kỹ năng:{" "}
                      <b className={lensMode === "missing" ? "text-danger" : "text-positive"}>
                        {lensMode === "missing" ? `Thiếu "${lensSkill}"` : `Có "${lensSkill}"`}
                      </b>
                    </>
                  )}
                  {canCompare && !lensSkill && " · Chọn “+ So sánh” trên 2–3 hồ sơ để đối chiếu cạnh nhau."}
                </span>
                {hasFilters && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="cursor-pointer font-semibold text-accent hover:underline"
                  >
                    Đặt lại tất cả bộ lọc
                  </button>
                )}
              </div>
            </>
          )}

          <div className="mt-2.5 flex flex-col gap-2.5">
            {visible.length === 0 ? (
              <EmptyState
                title="Không có hồ sơ khớp điều kiện lọc"
                action={
                  <Button variant="secondary" small onClick={resetAllFilters}>
                    Đặt lại bộ lọc
                  </Button>
                }
              >
                Thử bỏ lọc kỹ năng JD đang chọn hoặc đổi từ khóa tìm kiếm.
              </EmptyState>
            ) : (
              visible.map((c) => (
                <CandidateCard
                  key={c.id}
                  candidate={c}
                  rank={recruiterMode ? (rankOf.get(c.id) ?? 0) : undefined}
                  embeddingWeight={activeWeight}
                  editable={canModifyCandidate(user, job, c)}
                  canManagePipeline={recruiterMode}
                  emailEnabled={!!config?.email_enabled}
                  deleteLabel={recruiterMode ? "Xóa ứng viên" : "Rút hồ sơ"}
                  focusedSkill={lensSkill}
                  selectedForCompare={selectedIdSet.has(c.id)}
                  compareDisabled={selectedForCompare.length >= 3}
                  onToggleCompare={canCompare ? toggleCompare : undefined}
                  onUpdated={onUpdated}
                  onDeleted={onDeleted}
                />
              ))
            )}
          </div>

          {selectedForCompare.length > 0 && (
            <div
              data-testid="compare-bar"
              className="overlay-glass sticky bottom-4 z-30 mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-accent px-4 py-3"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold tabular-nums text-ink">
                  Đã chọn so sánh ({selectedForCompare.length}/3):
                </span>
                {selectedForCompare.map((c) => (
                  <span
                    key={c.id}
                    className="inline-flex items-center gap-1.5 rounded-[6px] border border-accent/25 bg-accent-soft px-2 py-1 font-semibold text-accent"
                  >
                    <span className="max-w-36 truncate">{c.parsed.full_name || c.filename}</span>
                    <button
                      type="button"
                      aria-label={`Bỏ chọn ${c.parsed.full_name || c.filename}`}
                      onClick={() => toggleCompare(c.id)}
                      className="inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-[4px] transition-colors hover:bg-danger-soft hover:text-danger"
                    >
                      <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M18 6 6 18" />
                        <path d="m6 6 12 12" />
                      </svg>
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  small
                  onClick={() => {
                    setCompareIds([]);
                    setShowCompare(false);
                  }}
                >
                  Bỏ chọn hết
                </Button>
                <Button small disabled={selectedForCompare.length < 2} onClick={() => setShowCompare(true)}>
                  {selectedForCompare.length < 2
                    ? "Chọn thêm ít nhất 1 hồ sơ"
                    : `Đối chiếu trực tiếp (${selectedForCompare.length})`}
                </Button>
              </div>
            </div>
          )}

          {showCompare && selectedForCompare.length >= 2 && (
            <CandidateCompareModal
              job={job}
              candidates={selectedForCompare}
              rankOf={rankOf}
              showRank={recruiterMode}
              embeddingWeight={activeWeight}
              onRemove={(id) => toggleCompare(id)}
              onClose={() => setShowCompare(false)}
            />
          )}

          {showTalentPool && (
            <TalentPoolModal job={job} onClose={() => setShowTalentPool(false)} />
          )}
        </>
      )}
    </section>
  );
}
