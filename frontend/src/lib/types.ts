// Kiểu dữ liệu khớp với backend/app/core/models.py

export type Role = "admin" | "recruiter" | "viewer";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  is_active: boolean;
  created_at: string;
  recruiter_requested_at: boolean;
  email_verified: boolean;
}

export interface CreateUserPayload {
  email: string;
  name?: string;
  role: Role;
  password: string;
}

export interface UpdateUserPayload {
  name?: string;
  role?: Role;
  is_active?: boolean;
  password?: string;
  recruiter_requested_at?: boolean;
  email_verified?: boolean;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface LoginResponse {
  access_token: string | null;
  token_type: string;
  user: User | null;
  otp_required: boolean;
  otp_token: string | null;
}

export interface RegisterResponse {
  access_token: string | null;
  token_type: string;
  user: User;
  verification_required: boolean;
}

export interface AuthConfig {
  setup_required: boolean;
  registration_enabled: boolean;
  google_client_id: string | null;
  email_enabled: boolean;
  email_verification_required: boolean;
  login_otp_required: boolean;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  actor_email: string;
  action: string;
  target_id: string | null;
  target_label: string;
  detail: string;
  created_at: string;
}

export interface ParsedJob {
  title: string;
  seniority_level: string;
  required_skills: string[];
  preferred_skills: string[];
  min_years_experience: number | null;
  education_requirement: string;
  languages_required: string[];
  responsibilities: string[];
  location: string;
  summary: string;
}

export interface Job {
  id: string;
  title: string;
  raw_text: string;
  parsed: ParsedJob;
  created_at: string;
  candidate_count: number;
  owner_id: string | null;
  embedding_weight?: number;
}

export interface UpdateJobWeightsResponse {
  job: Job;
  candidates: Candidate[];
}

export interface WorkExperienceItem {
  company: string;
  title: string;
  start_date: string;
  end_date: string;
  duration_years: number | null;
  description: string;
}

export interface EducationItem {
  school: string;
  degree: string;
  major: string;
  graduation_year: string;
}

export interface ParsedCV {
  full_name: string;
  email: string;
  phone: string;
  location: string;
  total_years_experience: number | null;
  skills: string[];
  work_experience: WorkExperienceItem[];
  education: EducationItem[];
  certifications: string[];
  languages: string[];
  summary: string;
}

export interface MatchResult {
  embedding_score: number;
  llm_score: number;
  final_score: number;
  matched_skills: string[];
  missing_required_skills: string[];
  preferred_matched_skills?: string[];
  preferred_skill_score?: number | null;
  experience_fit: string;
  strengths: string[];
  concerns: string[];
  explanation: string;
  recommendation: string;
  /** Cảnh báo: nghi ngờ prompt injection, điểm Embedding/LLM lệch bất thường. */
  warnings?: string[];
}

export type CandidateStatus = "new" | "shortlisted" | "interview" | "hired" | "rejected";

export interface InterviewQuestionItem {
  category: string;
  question: string;
  why_ask: string;
  expected_signals: string;
}

export interface InterviewGuide {
  focus_summary: string;
  questions: InterviewQuestionItem[];
  generated_at: string | null;
}

export interface Candidate {
  id: string;
  job_id: string;
  filename: string;
  parsed: ParsedCV;
  match: MatchResult;
  created_at: string;
  owner_id: string | null;
  status: CandidateStatus;
  recruiter_note: string;
  interview_guide?: InterviewGuide | null;
  contact_email?: string;
  last_notified_status?: CandidateStatus | null;
  last_notified_at?: string | null;
  storage_key?: string | null;
  consent_at?: string | null;
}

export interface CandidateFileUrl {
  url: string;
  filename: string;
  expires_in: number;
}

export interface TalentPoolMatch {
  candidate_id: string;
  source_job_id: string;
  full_name: string;
  email: string;
  skills: string[];
  matched_skills: string[];
  similarity_score: number;
  status: CandidateStatus;
}

export interface UpdateCandidatePayload {
  status?: CandidateStatus;
  recruiter_note?: string;
  notify_email?: boolean;
  email_message?: string;
}

export interface BatchEmailFailure {
  candidate_id: string;
  candidate_name: string;
  email: string;
  status: CandidateStatus;
  detail: string;
}

export interface AutoTriagePayload {
  shortlist_from: number | null;
  reject_below: number | null;
  notify_shortlist?: boolean;
  notify_reject?: boolean;
  include_existing_shortlist?: boolean;
  notify_candidate_ids?: string[];
  shortlist_email_message?: string;
  reject_email_message?: string;
}

export interface AutoTriageResponse {
  shortlisted_count: number;
  rejected_count: number;
  emailed_shortlist_count?: number;
  emailed_reject_count?: number;
  skipped_no_email_count?: number;
  skipped_warning_count?: number;
  skipped_already_notified_count?: number;
  email_failures?: BatchEmailFailure[];
  candidates: Candidate[];
}

export interface UploadError {
  filename: string;
  detail: string;
}

export type UploadStatus = "queued" | "processing" | "done" | "failed";

export interface UploadJob {
  id: string;
  job_id: string;
  filename: string;
  status: UploadStatus;
  attempts: number;
  error: string;
  candidate_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface UploadResponse {
  /** Hàng đợi bất đồng bộ (HTTP 202): theo dõi tiến độ bằng polling. */
  uploads?: UploadJob[];
  /** Chỉ có ở chế độ inline (UPLOAD_MODE=inline). */
  candidates?: Candidate[];
  errors?: UploadError[];
}