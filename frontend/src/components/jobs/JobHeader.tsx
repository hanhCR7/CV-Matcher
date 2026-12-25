"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { CV_ACCEPT, errorMessage, formatDate, listCandidates, listUploads, uploadCandidates } from "@/lib/jobs";
import type { Candidate, Job, UploadError, UploadJob } from "@/lib/types";
import { Alert, Button, Skeleton, Spinner } from "@/components/ui";
import { Card, Chip, ChipList } from "./bits";
import { DropZone } from "./DropZone";

export function JobHeader({
  job,
  editable,
  deleting,
  onConfirmDelete,
}: {
  job: Job;
  editable: boolean;
  deleting: boolean;
  onConfirmDelete: () => void;
}) {
  const [showRaw, setShowRaw] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const p = job.parsed;

  return (
    <Card className="mt-2.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {p.seniority_level && <Chip tone="accent">{p.seniority_level}</Chip>}
            {p.min_years_experience != null && <Chip>Tối thiểu {p.min_years_experience} năm KN</Chip>}
            {p.location && <Chip tone="amber">{p.location}</Chip>}
            <span className="text-xs tabular-nums text-muted">Tạo ngày {formatDate(job.created_at)}</span>
          </div>
          <h1 className="mt-2 font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
            {job.title}
          </h1>
        </div>

        {editable && !askDelete && (
          <button
            type="button"
            onClick={() => setAskDelete(true)}
            className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-[8px] border border-line bg-field px-3 text-xs font-semibold text-soft transition-colors hover:border-danger/35 hover:bg-danger-soft hover:text-danger"
          >
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 6h18" />
              <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
              <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
            </svg>
            <span>Xóa vị trí</span>
          </button>
        )}
      </div>

      {editable && askDelete && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-xs">
          <span className="font-medium text-danger">
            Xóa vị trí <b>&ldquo;{job.title}&rdquo;</b> cùng toàn bộ hồ sơ ứng viên? Thao tác này không thể hoàn tác.
          </span>
          <div className="flex items-center gap-2">
            <Button variant="secondary" small onClick={() => setAskDelete(false)} disabled={deleting}>
              Hủy
            </Button>
            <Button variant="danger" small onClick={onConfirmDelete} loading={deleting}>
              Xác nhận xóa
            </Button>
          </div>
        </div>
      )}

      <p className="mt-2 text-sm leading-relaxed text-soft">
        {p.summary || "Chưa có đoạn mô tả tóm tắt cho vị trí này."}
      </p>

      <div className="mt-4 grid gap-3.5 rounded-[12px] border border-line bg-subtle/45 p-3.5 md:grid-cols-2">
        <div>
          <div className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
            <span>Kỹ năng bắt buộc</span>
            <span className="text-xs font-normal tabular-nums text-soft">({p.required_skills.length})</span>
          </div>
          {p.required_skills.length ? (
            <ChipList items={p.required_skills} tone="accent" />
          ) : (
            <span className="text-xs text-soft">Không tách riêng kỹ năng bắt buộc.</span>
          )}
        </div>
        <div>
          <div className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-soft">
            <span>Kỹ năng ưu tiên</span>
            <span className="text-xs font-normal tabular-nums text-muted">({p.preferred_skills.length})</span>
          </div>
          {p.preferred_skills.length ? (
            <ChipList items={p.preferred_skills} tone="default" />
          ) : (
            <span className="text-xs text-soft">Không có yêu cầu bổ sung.</span>
          )}
        </div>
      </div>

      <button
        type="button"
        className="mt-3.5 inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-accent hover:underline"
        onClick={() => setShowRaw((v) => !v)}
        aria-expanded={showRaw}
      >
        <span>{showRaw ? "Ẩn chi tiết mô tả công việc" : "Xem chi tiết mô tả công việc (JD gốc)"}</span>
        <svg
          className={`h-3.5 w-3.5 transition-transform duration-150 ${showRaw ? "rotate-180" : ""}`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {showRaw && (
        <div className="mt-3.5 grid animate-fade-up gap-5 border-t border-line pt-3.5 text-sm md:grid-cols-2">
          <div className="flex flex-col gap-3">
            {p.responsibilities.length > 0 && (
              <div>
                <div className="mb-1.5 text-[13px] font-semibold text-ink">Trách nhiệm công việc</div>
                <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-soft sm:text-[13px]">
                  {p.responsibilities.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
            {p.education_requirement && (
              <div className="text-[13px]">
                <span className="font-semibold text-ink">Học vấn: </span>
                <span className="text-soft">{p.education_requirement}</span>
              </div>
            )}
            {p.languages_required.length > 0 && (
              <div className="text-[13px]">
                <span className="font-semibold text-ink">Ngoại ngữ: </span>
                <span className="text-soft">{p.languages_required.join(", ")}</span>
              </div>
            )}
          </div>
          <div>
            <div className="mb-1.5 text-[13px] font-semibold text-ink">Văn bản JD gốc</div>
            <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-[10px] border border-line bg-subtle/50 p-3 font-sans text-xs leading-relaxed text-soft">
              {job.raw_text}
            </pre>
          </div>
        </div>
      )}
    </Card>
  );
}

const UPLOAD_STATUS_META: Record<
  UploadJob["status"],
  { label: string; badgeClass: string }
> = {
  queued: {
    label: "Đang chờ",
    badgeClass: "border-line bg-subtle text-soft",
  },
  processing: {
    label: "Đang phân tích…",
    badgeClass: "border-accent/30 bg-accent-soft text-accent",
  },
  done: {
    label: "Hoàn tất",
    badgeClass: "border-positive/30 bg-positive-soft text-positive",
  },
  failed: {
    label: "Lỗi",
    badgeClass: "border-danger/30 bg-danger-soft text-danger",
  },
};

export function CvUpload({
  jobId,
  recruiterMode,
  onUploaded,
}: {
  jobId: string;
  recruiterMode: boolean;
  onUploaded: (c: Candidate[]) => void;
}) {
  const [busyCount, setBusyCount] = useState(0);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [uploadItems, setUploadItems] = useState<UploadJob[]>([]);
  const [error, setError] = useState("");
  const [fileErrors, setFileErrors] = useState<UploadError[]>([]);
  const [ok, setOk] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(true);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** Hỏi trạng thái hàng đợi mỗi ~1,5 giây cho tới khi mọi tệp vừa nộp xong (done/failed). */
  async function waitForUploads(initial: UploadJob[]): Promise<UploadJob[]> {
    const countFinished = (items: UploadJob[]) =>
      items.filter((u) => u.status === "done" || u.status === "failed").length;

    let ordered = initial;
    const initialDone = countFinished(ordered);
    setUploadItems(ordered);
    setProgress({ done: initialDone, total: initial.length });
    if (initialDone >= initial.length) return ordered;

    const deadline = Date.now() + 15 * 60 * 1000;
    let consecutiveErrors = 0;
    while (mounted.current && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      if (!mounted.current) break;
      let fetched: UploadJob[];
      try {
        fetched = await listUploads(jobId);
        consecutiveErrors = 0;
      } catch (err) {
        consecutiveErrors += 1;
        const fatalStatus =
          err instanceof ApiError && (err.status === 401 || err.status === 403 || err.status === 404);
        if (fatalStatus || consecutiveErrors >= 5) {
          throw err;
        }
        continue;
      }
      const byId = new Map(fetched.map((u) => [u.id, u]));
      ordered = initial.map((u) => byId.get(u.id) ?? u);
      const finished = countFinished(ordered);
      if (mounted.current) {
        setUploadItems(ordered);
        setProgress({ done: finished, total: initial.length });
      }
      if (finished >= initial.length) return ordered;
    }
    return ordered;
  }

  async function upload(files: File[]) {
    setError("");
    setFileErrors([]);
    setOk("");
    setBusyCount(files.length);
    setUploadItems([]);
    setProgress({ done: 0, total: files.length });
    try {
      const res = await uploadCandidates(jobId, files, consentAccepted);
      if (res.uploads?.length && !res.candidates?.length) {
        // Chế độ bất đồng bộ (HTTP 202): CV nằm trong hàng đợi, theo dõi tiến độ từng file rồi nạp kết quả.
        const finished = await waitForUploads(res.uploads);
        if (!mounted.current) return;
        const doneIds = new Set(finished.filter((u) => u.status === "done" && u.candidate_id).map((u) => u.candidate_id));
        const added = doneIds.size ? (await listCandidates(jobId)).filter((c) => doneIds.has(c.id)) : [];
        onUploaded(added);
        setFileErrors(finished.filter((u) => u.status === "failed").map((u) => ({ filename: u.filename, detail: u.error || "Xử lý thất bại." })));
        const pending = res.uploads.length - finished.filter((u) => u.status === "done" || u.status === "failed").length;
        if (pending > 0) {
          setOk(
            `Đã xử lý ${added.length}/${files.length} hồ sơ; ${pending} hồ sơ vẫn đang chạy nền, hãy tải lại trang sau ít phút.`,
          );
        } else if (added.length > 0) {
          setOk(`Đã phân tích và đối chiếu thành công ${added.length}/${files.length} hồ sơ.`);
        }
      } else {
        const added = res.candidates ?? [];
        onUploaded(added);
        setFileErrors(res.errors ?? []);
        if (added.length > 0) {
          setOk(`Đã phân tích và đối chiếu thành công ${added.length}/${files.length} hồ sơ.`);
        }
      }
    } catch (err) {
      if (mounted.current) setError(errorMessage(err));
    } finally {
      if (mounted.current) {
        setBusyCount(0);
        setProgress(null);
        setUploadItems([]);
      }
    }
  }

  return (
    <div>
      <DropZone
        testId="cv-dropzone"
        accept={CV_ACCEPT}
        multiple
        compact
        disabled={busyCount > 0}
        title={
          recruiterMode
            ? "Tải lên hàng loạt CV ứng viên để chấm điểm & đối chiếu kỹ năng"
            : "Nộp CV ứng tuyển & nhận đánh giá mức độ phù hợp"
        }
        hint="Kéo thả hoặc chọn nhiều file PDF (kể cả PDF scan), DOCX, TXT, Markdown hoặc ảnh chụp CV (PNG, JPG, WEBP — tự động nhận dạng OCR)."
        buttonLabel={recruiterMode ? "Chọn tệp CV" : "Chọn CV của bạn"}
        onFiles={upload}
        onRejected={(names) => setError(`Đã bỏ qua định dạng chưa hỗ trợ: ${names.join(", ")}`)}
      />
      <label className="mt-2 flex cursor-pointer items-start gap-2 text-xs text-soft">
        <input
          type="checkbox"
          checked={consentAccepted}
          onChange={(e) => setConsentAccepted(e.target.checked)}
          className="mt-0.5 h-3.5 w-3.5 rounded border-line-strong accent-accent"
          data-testid="upload-consent-checkbox"
        />
        <span>
          Tôi xác nhận đồng ý để hệ thống xử lý dữ liệu cá nhân trong CV bằng AI để đối chiếu với vị trí tuyển dụng này.
        </span>
      </label>
      <div className="mt-3 empty:hidden">
        {busyCount > 0 && (
          <div className="surface-card mb-3 px-4 py-3" data-testid="cv-upload-progress">
            <Spinner
              label={
                progress
                  ? `Hệ thống đang xử lý nền ${progress.done}/${progress.total} hồ sơ CV (có thể mất vài chục giây)…`
                  : `Đang gửi ${busyCount} hồ sơ CV…`
              }
            />
            {uploadItems.length > 0 && (
              <ul className="mt-2.5 divide-y divide-line border-t border-line pt-2 text-xs">
                {uploadItems.map((item) => {
                  const meta = UPLOAD_STATUS_META[item.status] ?? UPLOAD_STATUS_META.queued;
                  return (
                    <li key={item.id} className="flex items-center justify-between gap-3 py-1.5">
                      <span className="min-w-0 truncate font-medium text-ink">{item.filename}</span>
                      <span
                        className={`shrink-0 rounded-[6px] border px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
        {error && (
          <Alert>
            <span className="whitespace-pre-line">{error}</span>
          </Alert>
        )}
        {ok && <Alert kind="ok">{ok}</Alert>}
        {fileErrors.length > 0 && (
          <Alert kind="warn">
            <div className="font-semibold">Một số tệp không xử lý được:</div>
            <ul className="mt-1 list-disc pl-5">
              {fileErrors.map((e, i) => (
                <li key={i}>
                  <b>{e.filename}</b>: {e.detail}
                </li>
              ))}
            </ul>
          </Alert>
        )}
      </div>
    </div>
  );
}

export function JobDetailSkeleton() {
  return (
    <div className="mx-auto max-w-6xl" role="status" aria-label="Đang tải chi tiết vị trí…">
      <Skeleton className="h-4 w-28" />
      <div className="surface-card mt-2.5 p-5 sm:p-6">
        <div className="flex gap-2">
          <Skeleton className="h-5 w-16" />
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-5 w-20" />
        </div>
        <Skeleton className="mt-3 h-7 w-1/2" />
        <Skeleton className="mt-2.5 h-4 w-4/5" />
        <div className="mt-4 grid gap-3.5 md:grid-cols-2">
          <Skeleton className="h-18 rounded-[10px]" />
          <Skeleton className="h-18 rounded-[10px]" />
        </div>
      </div>
      <Skeleton className="mt-4 h-18 rounded-[14px]" />
      <div className="mt-7 space-y-3">
        <Skeleton className="h-6 w-72" />
        <Skeleton className="h-16 rounded-[14px]" />
        <Skeleton className="h-24 rounded-[14px]" />
        <Skeleton className="h-24 rounded-[14px]" />
        <Skeleton className="h-24 rounded-[14px]" />
      </div>
    </div>
  );
}
