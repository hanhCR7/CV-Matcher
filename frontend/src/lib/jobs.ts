// Lời gọi API cho vị trí tuyển dụng và ứng viên, cùng vài hàm tiện ích hiển thị.
import { api } from "./api";
import type {
  AutoTriagePayload,
  AutoTriageResponse,
  Candidate,
  CandidateFileUrl,
  CandidateStatus,
  InterviewGuide,
  Job,
  TalentPoolMatch,
  UpdateCandidatePayload,
  UpdateJobWeightsResponse,
  UploadJob,
  UploadResponse,
} from "./types";

export const listJobs = () => api<Job[]>("/jobs");
export const getJob = (id: string) => api<Job>(`/jobs/${encodeURIComponent(id)}`);
export const deleteJob = (id: string) => api(`/jobs/${encodeURIComponent(id)}`, { method: "DELETE" });

export const createJobFromText = (raw_text: string, title?: string) =>
  api<Job>("/jobs", { method: "POST", json: { raw_text, title: title?.trim() || null } });

export function createJobFromFile(file: File) {
  const body = new FormData();
  body.append("file", file);
  return api<Job>("/jobs/upload", { method: "POST", body });
}

export const listCandidates = (jobId: string) =>
  api<Candidate[]>(`/jobs/${encodeURIComponent(jobId)}/candidates`);

export const listManagedCandidatesByJob = () =>
  api<Record<string, Candidate[]>>("/candidates/by-job");

export function uploadCandidates(jobId: string, files: File[], consentAccepted = true) {
  const body = new FormData();
  for (const f of files) body.append("files", f);
  body.append("consent_accepted", consentAccepted ? "true" : "false");
  return api<UploadResponse>(`/jobs/${encodeURIComponent(jobId)}/candidates`, { method: "POST", body });
}

export const getCandidateFileUrl = (candidateId: string) =>
  api<CandidateFileUrl>(`/candidates/${encodeURIComponent(candidateId)}/file`);

export const getJobTalentPool = (jobId: string, limit = 10, minScore = 0) =>
  api<TalentPoolMatch[]>(
    `/jobs/${encodeURIComponent(jobId)}/talent-pool?limit=${encodeURIComponent(limit)}&min_score=${encodeURIComponent(minScore)}`,
  );

export const listUploads = (jobId: string) =>
  api<UploadJob[]>(`/jobs/${encodeURIComponent(jobId)}/uploads`);

export const deleteCandidate = (id: string) => api(`/candidates/${encodeURIComponent(id)}`, { method: "DELETE" });

export const updateCandidate = (id: string, payload: UpdateCandidatePayload) =>
  api<Candidate>(`/candidates/${encodeURIComponent(id)}`, { method: "PATCH", json: payload });

export const autoTriageCandidates = (jobId: string, payload: AutoTriagePayload) =>
  api<AutoTriageResponse>(`/jobs/${encodeURIComponent(jobId)}/candidates/auto-triage`, {
    method: "POST",
    json: payload,
  });

export const generateInterviewGuide = (candidateId: string) =>
  api<Candidate>(`/candidates/${encodeURIComponent(candidateId)}/interview-guide`, {
    method: "POST",
  });

export const DEFAULT_EMBEDDING_WEIGHT = 40;

export const updateJobWeights = (jobId: string, embedding_weight: number) =>
  api<UpdateJobWeightsResponse>(`/jobs/${encodeURIComponent(jobId)}/weights`, {
    method: "PATCH",
    json: { embedding_weight },
  });

export function recommendationFromScore(score: number): string {
  if (score >= 90) return "Rất phù hợp";
  if (score >= 75) return "Phù hợp";
  if (score >= 50) return "Cân nhắc";
  return "Chưa phù hợp";
}

/** Tính lại điểm tổng & nhãn đề xuất ngay trên trình duyệt để HR xem trước thứ hạng tức thì khi kéo thanh gạt. */
export function recomputeCandidateWithWeight(candidate: Candidate, embeddingWeight: number): Candidate {
  const safeW = Math.max(0, Math.min(100, Math.round(embeddingWeight)));
  const wEmb = safeW / 100;
  const rawFinal = wEmb * candidate.match.embedding_score + (1 - wEmb) * candidate.match.llm_score;
  const newFinal = Math.round(rawFinal * 10) / 10;
  return {
    ...candidate,
    match: {
      ...candidate.match,
      final_score: newFinal,
      recommendation: recommendationFromScore(newFinal),
    },
  };
}

export function formatInterviewGuideText(candidateName: string, guide: InterviewGuide): string {
  const lines: string[] = [`BỘ CÂU HỎI PHỎNG VẤN — ${candidateName}`];
  if (guide.focus_summary) {
    lines.push(`Trọng tâm: ${guide.focus_summary}`);
  }
  lines.push("");
  guide.questions.forEach((q, i) => {
    lines.push(`${i + 1}. [${q.category || "Chuyên môn"}] ${q.question}`);
    if (q.why_ask) lines.push(`   - Mục đích hỏi: ${q.why_ask}`);
    if (q.expected_signals) lines.push(`   - Tín hiệu kỳ vọng: ${q.expected_signals}`);
    lines.push("");
  });
  return lines.join("\n").trim();
}

// ---- Quy trình tuyển dụng (Shortlist pipeline) ----
export const CANDIDATE_STATUS_ORDER: CandidateStatus[] = [
  "new",
  "shortlisted",
  "interview",
  "hired",
  "rejected",
];

export const CANDIDATE_STATUS_LABEL: Record<CandidateStatus, string> = {
  new: "Mới nộp",
  shortlisted: "Shortlist",
  interview: "Mời phỏng vấn",
  hired: "Trúng tuyển",
  rejected: "Từ chối",
};

export const CANDIDATE_STATUS_STYLE: Record<CandidateStatus, string> = {
  new: "bg-line text-soft",
  shortlisted: "bg-amber-soft text-amber",
  interview: "bg-info-soft text-info",
  hired: "bg-accent-soft text-accent",
  rejected: "bg-danger-soft text-danger",
};

// ---- Định dạng file được backend hỗ trợ ----
export const JD_ACCEPT = ".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp";
export const CV_ACCEPT = ".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp";

export function hasAllowedExt(name: string, accept: string): boolean {
  const dot = name.lastIndexOf(".");
  if (dot < 0) return false;
  const ext = name.slice(dot).toLowerCase();
  return accept.split(",").includes(ext);
}

// ---- Mức độ phù hợp ----
export type Rating = "very_good" | "good" | "consider" | "not_good" | "unknown";

/** Gom chuỗi recommendation (LLM hoặc dự phòng theo điểm) về 4 mức cố định. */
export function ratingOf(c: Candidate): Rating {
  const r = (c.match.recommendation || "").toLowerCase();
  if (r.includes("rất phù hợp")) return "very_good";
  if (r.includes("chưa phù hợp")) return "not_good";
  if (r.includes("phù hợp")) return "good";
  if (r.includes("cân nhắc")) return "consider";
  return "unknown";
}

export const RATING_LABEL: Record<Rating, string> = {
  very_good: "Rất phù hợp",
  good: "Phù hợp",
  consider: "Cân nhắc",
  not_good: "Chưa phù hợp",
  unknown: "Chưa đánh giá",
};

export const RATING_STYLE: Record<Rating, string> = {
  very_good: "bg-accent-soft text-accent",
  good: "bg-info-soft text-info",
  consider: "bg-amber-soft text-amber",
  not_good: "bg-danger-soft text-danger",
  unknown: "bg-line text-soft",
};

/** Màu theo điểm: xanh lá ≥ 75, xanh dương ≥ 60, vàng ≥ 40, đỏ còn lại. */
export function scoreTone(score: number): { text: string; bar: string; ring: string } {
  if (score >= 75) return { text: "text-accent", bar: "bg-accent", ring: "border-accent" };
  if (score >= 60) return { text: "text-info", bar: "bg-info", ring: "border-info" };
  if (score >= 40) return { text: "text-amber", bar: "bg-amber", ring: "border-amber" };
  return { text: "text-danger", bar: "bg-danger", ring: "border-danger" };
}

export function resolveCandidateEmail(
  c: Pick<Candidate, "contact_email" | "parsed">,
): string {
  for (const raw of [c.contact_email, c.parsed?.email]) {
    const val = (raw ?? "").trim();
    if (!val || !val.includes("@") || /\s/.test(val)) continue;
    const at = val.indexOf("@");
    if (at > 0 && at < val.length - 1) return val;
  }
  return "";
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Có lỗi xảy ra.";
}

// ---- Xuất báo cáo xếp hạng CSV chuẩn UTF-8 BOM cho Excel tiếng Việt ----
function buildCsvHeaders(embeddingWeight = DEFAULT_EMBEDDING_WEIGHT): string[] {
  const embW = Math.max(0, Math.min(100, Math.round(embeddingWeight)));
  const llmW = 100 - embW;
  return [
    "Hạng",
    "Họ và tên",
    "Email",
    "Số điện thoại",
    "Địa điểm",
    "Số năm kinh nghiệm",
    "Điểm tổng (/100)",
    `Điểm ngữ nghĩa (${embW}%)`,
    `Điểm đánh giá AI (${llmW}%)`,
    "Đề xuất AI",
    "Trạng thái tuyển dụng",
    "Kỹ năng bắt buộc đã khớp",
    "Kỹ năng bắt buộc còn thiếu",
    "Đánh giá kinh nghiệm",
    "Điểm mạnh",
    "Điểm cần lưu ý",
    "Nhận xét AI",
    "Ghi chú nội bộ HR",
    "Tên file CV",
    "Ngày nộp",
  ];
}

function sanitizeCsvText(val: string | null | undefined): string {
  if (!val) return "";
  const cleaned = val.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (/^[=+\-@\t\r]/.test(cleaned)) return `'${cleaned}`;
  return cleaned;
}

function escapeCsvCell(val: string | number): string {
  const s = String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function slugifyTitle(title: string): string {
  return (
    title
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "vi-tri"
  );
}

/** Tải về file CSV (kèm UTF-8 BOM `\uFEFF` để mở trực tiếp trên Excel không lỗi font tiếng Việt). */
export function downloadCandidatesCsv(
  job: Job,
  rows: Candidate[],
  rankOf: Map<string, number>,
  embeddingWeightOverride?: number,
): void {
  const headers = buildCsvHeaders(embeddingWeightOverride ?? job.embedding_weight ?? DEFAULT_EMBEDDING_WEIGHT);
  const lines: string[] = [headers.map(escapeCsvCell).join(",")];

  for (const c of rows) {
    const p = c.parsed;
    const m = c.match;
    const st: CandidateStatus = c.status ?? "new";
    let phone = sanitizeCsvText(p.phone);
    if (phone && /^0\d+$/.test(phone)) phone = `'${phone}`;

    const cells: (string | number)[] = [
      rankOf.get(c.id) ?? "",
      sanitizeCsvText(p.full_name || c.filename),
      sanitizeCsvText(p.email || c.contact_email),
      phone,
      sanitizeCsvText(p.location),
      p.total_years_experience != null ? p.total_years_experience : "",
      Number(m.final_score.toFixed(1)),
      Number(m.embedding_score.toFixed(1)),
      Number(m.llm_score.toFixed(1)),
      sanitizeCsvText(m.recommendation || RATING_LABEL[ratingOf(c)]),
      CANDIDATE_STATUS_LABEL[st],
      sanitizeCsvText(m.matched_skills.join("; ")),
      sanitizeCsvText(m.missing_required_skills.join("; ")),
      sanitizeCsvText(m.experience_fit),
      sanitizeCsvText(m.strengths.join("; ")),
      sanitizeCsvText(m.concerns.join("; ")),
      sanitizeCsvText(m.explanation),
      sanitizeCsvText(c.recruiter_note),
      sanitizeCsvText(c.filename),
      formatDate(c.created_at),
    ];
    lines.push(cells.map(escapeCsvCell).join(","));
  }

  const csvBody = "\uFEFF" + lines.join("\r\n") + "\r\n";
  const blob = new Blob([csvBody], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const today = new Date().toISOString().slice(0, 10);
  const link = document.createElement("a");
  link.href = url;
  link.download = `xep-hang-${slugifyTitle(job.title)}-${today}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
