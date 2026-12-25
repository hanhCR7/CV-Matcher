"""Pydantic schemas shared across the API."""
from __future__ import annotations

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, Field


# ---------- Parsed structures (produced by the LLM extractor) ----------

class ParsedJob(BaseModel):
    title: str = ""
    seniority_level: str = ""  # intern / junior / mid / senior / lead / manager...
    required_skills: List[str] = Field(default_factory=list)
    preferred_skills: List[str] = Field(default_factory=list)
    min_years_experience: Optional[float] = None
    education_requirement: str = ""
    languages_required: List[str] = Field(default_factory=list)
    responsibilities: List[str] = Field(default_factory=list)
    location: str = ""
    summary: str = ""


class WorkExperienceItem(BaseModel):
    company: str = ""
    title: str = ""
    start_date: str = ""
    end_date: str = ""
    duration_years: Optional[float] = None
    description: str = ""


class EducationItem(BaseModel):
    school: str = ""
    degree: str = ""
    major: str = ""
    graduation_year: str = ""


class ParsedCV(BaseModel):
    full_name: str = ""
    email: str = ""
    phone: str = ""
    location: str = ""
    total_years_experience: Optional[float] = None
    skills: List[str] = Field(default_factory=list)
    work_experience: List[WorkExperienceItem] = Field(default_factory=list)
    education: List[EducationItem] = Field(default_factory=list)
    certifications: List[str] = Field(default_factory=list)
    languages: List[str] = Field(default_factory=list)
    summary: str = ""


# ---------- Matching result ----------

class MatchResult(BaseModel):
    embedding_score: float  # 0-100, semantic similarity (skills+experience vs JD)
    llm_score: float  # 0-100, LLM judgment of overall fit
    final_score: float  # 0-100, weighted combination
    matched_skills: List[str] = Field(default_factory=list)
    missing_required_skills: List[str] = Field(default_factory=list)
    preferred_matched_skills: List[str] = Field(default_factory=list)
    preferred_skill_score: Optional[float] = None
    experience_fit: str = ""  # short verdict e.g. "Đáp ứng (5/3 năm yêu cầu)"
    strengths: List[str] = Field(default_factory=list)
    concerns: List[str] = Field(default_factory=list)
    explanation: str = ""
    recommendation: str = ""  # "Rất phù hợp" / "Phù hợp" / "Cân nhắc" / "Chưa phù hợp"
    warnings: List[str] = Field(default_factory=list)  # cảnh báo: prompt injection, lệch điểm Embedding/LLM


# ---------- API request/response models ----------

class CreateJobRequest(BaseModel):
    title: Optional[str] = None
    raw_text: str


class JobOut(BaseModel):
    id: str
    title: str
    raw_text: str
    parsed: ParsedJob
    created_at: datetime
    candidate_count: int = 0
    owner_id: Optional[str] = None  # user ID of the creator, if available
    embedding_weight: int = 40  # 0..100 (% trọng số kỹ năng/ngữ nghĩa; phần còn lại là đánh giá AI)


class UpdateJobWeightsRequest(BaseModel):
    embedding_weight: int


class UpdateJobWeightsResponse(BaseModel):
    job: JobOut
    candidates: List["CandidateOut"] = Field(default_factory=list)


CANDIDATE_STATUSES = ("new", "shortlisted", "interview", "hired", "rejected")


class InterviewQuestionItem(BaseModel):
    category: str = ""
    question: str
    why_ask: str = ""
    expected_signals: str = ""


class InterviewGuide(BaseModel):
    focus_summary: str = ""
    questions: List[InterviewQuestionItem] = Field(default_factory=list)
    generated_at: Optional[datetime] = None


class CandidateOut(BaseModel):
    id: str
    job_id: str
    filename: str
    parsed: ParsedCV
    match: MatchResult
    created_at: datetime
    owner_id: Optional[str] = None  # user ID of the uploader, if available
    status: str = "new"
    recruiter_note: str = ""
    interview_guide: Optional[InterviewGuide] = None
    contact_email: str = ""
    last_notified_status: Optional[str] = None
    last_notified_at: Optional[datetime] = None
    storage_key: Optional[str] = None
    consent_at: Optional[datetime] = None


class CandidateFileUrlOut(BaseModel):
    url: str
    filename: str
    expires_in: int = 300


class TalentPoolMatch(BaseModel):
    candidate_id: str
    source_job_id: str
    full_name: str
    email: str = ""
    skills: List[str] = Field(default_factory=list)
    matched_skills: List[str] = Field(default_factory=list)
    similarity_score: float
    status: str = "new"


class UpdateCandidateRequest(BaseModel):
    status: Optional[str] = None
    recruiter_note: Optional[str] = None
    notify_email: bool = False
    email_message: Optional[str] = None


class BatchEmailFailure(BaseModel):
    candidate_id: str
    candidate_name: str
    email: str
    status: str
    detail: str


class AutoTriageRequest(BaseModel):
    shortlist_from: Optional[float] = 75.0
    reject_below: Optional[float] = 50.0
    notify_shortlist: bool = False
    notify_reject: bool = False
    include_existing_shortlist: bool = False
    notify_candidate_ids: Optional[List[str]] = None
    shortlist_email_message: Optional[str] = None
    reject_email_message: Optional[str] = None


class AutoTriageResponse(BaseModel):
    shortlisted_count: int = 0
    rejected_count: int = 0
    emailed_shortlist_count: int = 0
    emailed_reject_count: int = 0
    skipped_no_email_count: int = 0
    skipped_warning_count: int = 0
    skipped_already_notified_count: int = 0
    email_failures: List[BatchEmailFailure] = Field(default_factory=list)
    candidates: List[CandidateOut] = Field(default_factory=list)


class UploadError(BaseModel):
    filename: str
    detail: str


class UploadJobOut(BaseModel):
    """Trạng thái xử lý của một file CV trong hàng đợi upload bất đồng bộ."""

    id: str
    job_id: str
    filename: str
    status: str  # "queued" | "processing" | "done" | "failed"
    attempts: int = 0
    error: str = ""
    candidate_id: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class UploadResponse(BaseModel):
    """Kết quả nộp CV. Chế độ async: `uploads` (HTTP 202) để polling; chế độ inline: có thêm candidates/errors."""

    uploads: List[UploadJobOut] = Field(default_factory=list)
    candidates: List[CandidateOut] = Field(default_factory=list)
    errors: List[UploadError] = Field(default_factory=list)


class ErrorResponse(BaseModel):
    detail: str

class UserOut(BaseModel):
    id: str
    email: str
    name: str
    role: str  # "admin" | "recruiter" | "viewer"
    is_active: bool = True
    created_at: datetime
    recruiter_requested_at: bool = False  # True if user requested recruiter role, pending approval
    email_verified: bool = False


class SetupRequest(BaseModel):
    email: str
    name: str = ""
    password: str


class LoginRequest(BaseModel):
    email: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class LoginResponse(BaseModel):
    access_token: Optional[str] = None
    token_type: str = "bearer"
    user: Optional[UserOut] = None
    otp_required: bool = False
    otp_token: Optional[str] = None


class RegisterResponse(BaseModel):
    access_token: Optional[str] = None
    token_type: str = "bearer"
    user: UserOut
    verification_required: bool = False

class RegisterRequest(BaseModel):
    email: str
    name: str = ""
    password: str

class CreateUserRequest(BaseModel):
    email: str
    name: str = ""
    role: str = "viewer"
    password: str


class UpdateUserRequest(BaseModel):
    name: Optional[str] = None
    role: Optional[str] = None
    is_active: Optional[bool] = None
    password: Optional[str] = None  # admin đặt lại mật khẩu cho người khác
    recruiter_requested_at: Optional[bool] = None
    email_verified: Optional[bool] = None

class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str

class GoogleLoginRequest(BaseModel):
    credential: str


class VerifyEmailRequest(BaseModel):
    token: str


class ResendVerificationRequest(BaseModel):
    email: str


class ForgotPasswordRequest(BaseModel):
    email: str


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str


class OtpResendRequest(BaseModel):
    otp_token: str


class OtpVerifyRequest(BaseModel):
    otp_token: str
    code: str


class AuditLogOut(BaseModel):
    id: str
    actor_id: Optional[str] = None
    actor_email: str
    action: str
    target_id: Optional[str] = None
    target_label: str = ""
    detail: str = ""
    created_at: datetime
