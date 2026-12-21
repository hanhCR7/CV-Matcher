# BÁO CÁO PHÂN TÍCH HỆ THỐNG CV-JD MATCHER 📊

> Cập nhật lần cuối: 20/12/2026 — đồng bộ kiến trúc PostgreSQL 16, Hàng đợi upload CV bất đồng bộ, Chống Prompt Injection, Tập đánh giá `eval/` & AI Interview Guide.

Tài liệu này cung cấp cái nhìn chi tiết về kiến trúc phần mềm, các chức năng cốt lõi, ngăn xếp công nghệ sử dụng, giải thích thuật toán chấm điểm, mô hình phân quyền và mô tả trực quan các luồng dữ liệu chính của hệ thống **CV-JD Matcher**.

---

## 1. Phân Tích Các Chức Năng Chính

Hệ thống được thiết kế với mục tiêu tối ưu hóa quy trình sàng lọc hồ sơ ban đầu của nhà tuyển dụng. Thay vì phải đọc thủ công từng CV, hệ thống tự động hóa quá trình bóc tách, chấm điểm, phân loại và theo dõi ứng viên qua các nhóm chức năng sau:

```mermaid
mindmap
  root((CV-JD Matcher))
    Quản lý Vị trí Tuyển dụng - JD
      Dán văn bản hoặc tải tệp PDF/DOCX/TXT/MD/Ảnh
      Cấu trúc hóa thông tin qua OpenAI LLM
      Quyền sở hữu theo Nhà tuyển dụng
    Quản lý Hồ sơ Ứng viên - CV
      Tải lên hàng loạt nhiều tệp tin
      OCR ảnh qua OpenAI Vision
      Tách dữ liệu cá nhân & sự nghiệp
    Đối chiếu Lai - Hybrid Matcher
      So khớp ngữ nghĩa cục bộ - mặc định 40%
      Đánh giá chuyên sâu bằng LLM - mặc định 60%
      Tùy chỉnh trọng số tức thì theo từng Job
      Sinh bộ câu hỏi phỏng vấn cá nhân hóa
    Pipeline Tuyển dụng
      Trạng thái Mới nộp → Shortlist → Phỏng vấn → Trúng tuyển / Từ chối
      Sàng lọc nhanh 1-Click theo ngưỡng điểm
      Ghi chú nội bộ HR & email thông báo
      Xuất CSV & so sánh ứng viên
    Xác thực & Bảo mật
      Cookie HttpOnly + CSRF
      OTP 2FA qua email & Google OAuth2
      Phân quyền Admin / Nhà tuyển dụng / Ứng viên
      Nhật ký hoạt động - Audit Log
```

### 1.1. Quản lý Vị trí Tuyển dụng (Job Description - JD)
- **Quyền tạo**: Chỉ `admin` và `recruiter` (dependency `require_writer`). Mỗi Job lưu `owner_id` là người tạo — chỉ chủ Job hoặc Admin được xóa Job, xem toàn bộ CV, đổi trạng thái ứng viên, sàng lọc nhanh và xuất CSV.
- **Đầu vào**: Văn bản thô dán trực tiếp (`POST /api/jobs`) hoặc tải tệp (`POST /api/jobs/upload`) với định dạng `.pdf`, `.docx`, `.txt`, `.md`, `.png`, `.jpg`, `.jpeg`, `.webp`.
- **Xử lý trích xuất**: Sử dụng OpenAI API phân tích nội dung JD để bóc tách thành định dạng JSON có cấu trúc (`ParsedJob` trong `backend/app/core/models.py`):
  - Tiêu đề công việc (`title`), cấp bậc tuyển dụng (`seniority_level` như Intern, Junior, Mid, Senior, Lead...).
  - Kỹ năng bắt buộc (`required_skills`) và kỹ năng ưu tiên (`preferred_skills`).
  - Số năm kinh nghiệm tối thiểu yêu cầu (`min_years_experience`).
  - Yêu cầu bằng cấp (`education_requirement`), ngoại ngữ (`languages_required`).
  - Danh sách trách nhiệm cốt lõi (`responsibilities`) và tóm tắt ngắn gọn vị trí (`summary`).
- **Xóa Job**: Ghi nhật ký `job.delete` kèm số CV bị xóa theo.

### 1.2. Quản lý Hồ sơ Ứng viên (CV Parsing)
- **Quyền nộp**: Mọi tài khoản đã đăng nhập (kể cả `viewer`) đều nộp được CV vào một Job. CV lưu `owner_id` là người tải lên; ứng viên chỉ xem/xóa được CV của chính mình.
- **Đầu vào**: Hỗ trợ tải lên đồng thời nhiều tệp CV (`POST /api/jobs/{job_id}/candidates`). Lỗi được báo **theo từng file** (`UploadResponse.errors`) — một file lỗi không làm hỏng cả lô; chỉ khi tất cả đều lỗi mới trả `422`.
- **Xử lý trích xuất**: Chuyển đổi file sang văn bản thô (`parser.py`, OCR cho ảnh qua `ocr.py`), sau đó sử dụng OpenAI API để cấu trúc thành schema (`ParsedCV`):
  - Thông tin cá nhân cơ bản: Họ tên, email, số điện thoại, địa điểm hiện tại.
  - Tổng số năm kinh nghiệm (`total_years_experience`) - ước lượng dựa trên dòng thời gian làm việc.
  - Danh sách kỹ năng chuyên môn (`skills`) đã được chuẩn hóa.
  - Kinh nghiệm làm việc chi tiết (`work_experience`): Công ty, vị trí, thời gian bắt đầu/kết thúc, số năm và mô tả công việc chính.
  - Học vấn (`education`), chứng chỉ (`certifications`), ngoại ngữ (`languages`) và tóm tắt hồ sơ (`summary`).

### 1.3. Đối chiếu Lai (Hybrid Matching Algorithm — `matcher.py`, `embeddings.py`)
Để chấm điểm một ứng viên, hệ thống kết hợp 2 phương pháp chấm điểm bổ trợ nhau:

#### A. Điểm Tương Đồng Ngữ Nghĩa (Embedding Score - Trọng số 40%)
Gồm 2 thành phần, tính bằng mô hình Sentence-BERT chạy cục bộ:
- **Fuzzy Skill Overlap (Skill Score)**: Với mỗi kỹ năng bắt buộc trong JD, hệ thống tìm kỹ năng có độ tương đồng Cosine cao nhất trong CV. Nếu độ tương đồng $\ge 0.62$ (ngưỡng thực nghiệm), kỹ năng đó được coi là khớp (matched), ngược lại là thiếu (missing). Skill Score = % kỹ năng bắt buộc khớp (JD không có kỹ năng bắt buộc → 100).
- **Profile Similarity**: Độ tương đồng Cosine giữa văn bản hồ sơ CV (tóm tắt + kỹ năng + kinh nghiệm) và văn bản JD (tiêu đề + tóm tắt + kỹ năng + trách nhiệm), quy đổi từ $[-1, 1]$ về thang $[0, 100]$:
  \[
  \text{Cosine Similarity}(A, B) = \frac{A \cdot B}{\|A\| \|B\|}
  \]
- **Tổng hợp**:
  \[
  \text{Embedding Score} = 0.6 \times \text{Skill Score} + 0.4 \times \text{Profile Similarity}
  \]
- *Ưu điểm*: Chạy cục bộ nhanh, phát hiện từ đồng nghĩa tốt (ví dụ: "ReactJS" $\approx$ "React", "Golang" $\approx$ "Go").

#### B. Điểm Đánh Giá Chuyên Sâu của LLM (LLM Score - Trọng số 60%)
- Gửi CV đã cấu trúc hóa, JD đã cấu trúc hóa cùng danh sách kỹ năng đã khớp/thiếu (tính trước ở bước A) sang OpenAI LLM (`_call_json`, `max_completion_tokens=1200`).
- Mô hình LLM đóng vai trò chuyên gia tuyển dụng, chấm điểm dựa trên:
  - Kỹ năng bắt buộc bị thiếu là yếu tố giảm điểm mạnh nhất.
  - Kinh nghiệm liên quan trực tiếp đến trách nhiệm của JD quan trọng hơn tổng số năm chung chung.
  - Độ phù hợp của cấp bậc và các yếu tố rủi ro (nhảy việc, khoảng trống sự nghiệp...).
  - Không suy diễn thông tin không được cung cấp (giới tính, tuổi, hôn nhân...).
- Kết quả trả về: `llm_score`, `experience_fit`, `strengths`, `concerns`, `explanation`, `recommendation`. Điểm LLM được ép về khoảng $[0, 100]$ (giá trị lỗi/NaN → 0).

#### C. Công thức tính điểm cuối cùng (Final Score — Tùy chỉnh trọng số $w$)
\[
\text{Final Score} = w \times \text{Embedding Score} + (1 - w) \times \text{LLM Score}
\]
- Mặc định $w = 0.40$ (`embedding_weight = 40`, tức 40% Embedding / 60% LLM). Chủ Job hoặc Admin có thể điều chỉnh tỷ lệ này qua `PATCH /api/jobs/{job_id}/weights` ($0$–$100\%$) để xếp hạng lại toàn bộ ứng viên tức thì trên PostgreSQL mà không tốn thêm token OpenAI.
- **Fallback khi không có mô hình Embedding** (mất mạng lần tải đầu, thiếu `torch`...): Skill Score chuyển sang so khớp chính xác không phân biệt hoa thường, và Embedding Score = Skill Score (bỏ phần Profile Similarity). Trọng số $w$ của Job vẫn giữ nguyên.
- **Fallback khuyến nghị**: Nếu LLM không trả `recommendation`, hệ thống tự suy ra theo Final Score: $\ge 90$ "Rất phù hợp", $\ge 75$ "Phù hợp", $\ge 50$ "Cân nhắc", còn lại "Chưa phù hợp".

### 1.4. Giao diện Phân tích trực quan (`/jobs/[id]`)
- Danh sách ứng viên xếp hạng theo `Final Score`, có **tìm kiếm**, **lọc theo mức đánh giá** (Rất phù hợp / Phù hợp / Cân nhắc / Chưa phù hợp — chuẩn hóa từ chuỗi `recommendation` qua `ratingOf`), **lọc theo trạng thái pipeline** và **sắp xếp**.
- Thẻ ứng viên (`CandidateCard.tsx`) hiển thị Điểm mạnh (`strengths`), Điểm cần lưu ý (`concerns`), Nhận xét tổng quan (`explanation`), Khuyến nghị (`recommendation`), kỹ năng khớp/thiếu; màu điểm theo ngưỡng 75 / 60 / 40.
- **So sánh trực tiếp** nhiều ứng viên cạnh nhau (`CandidateCompareModal.tsx`).

### 1.5. Pipeline Tuyển dụng & Ghi chú HR (`PATCH /api/candidates/{id}`)
- 5 trạng thái (`CANDIDATE_STATUSES`): `new` (Mới nộp) → `shortlisted` (Shortlist) → `interview` (Mời phỏng vấn) → `hired` (Trúng tuyển) / `rejected` (Từ chối).
- **Ghi chú nội bộ HR** (`recruiter_note`): chỉ chủ Job / Admin thấy; API tự xóa trường này khi trả dữ liệu cho ứng viên.
- **Email thông báo** (tùy chọn `notify_email` + `email_message`): gửi tới email trong CV, hoặc email tài khoản người nộp nếu CV không có. Trả `503` nếu chưa cấu hình máy chủ email.
- Mỗi lần đổi trạng thái được ghi nhật ký `candidate.status_change`.

### 1.6. Sàng lọc nhanh 1-Click (`POST /api/jobs/{job_id}/candidates/auto-triage`)
- HR chọn ngưỡng (mặc định `>= 75` → Shortlist, `< 50` → Từ chối), có xem trước số hồ sơ bị tác động trên giao diện trước khi xác nhận (*Human-in-the-loop*).
- **Chỉ áp dụng cho hồ sơ đang ở trạng thái `new`**; không ghi đè hồ sơ HR đã xử lý. Cập nhật hàng loạt trong một transaction PostgreSQL duy nhất (Batch SQL `unnest` không bị N+1 query).
- Kiểm tra hợp lệ: ít nhất một quy tắc, ngưỡng trong $[0, 100]$, ngưỡng Từ chối không lớn hơn ngưỡng Shortlist. Ghi nhật ký `candidate.auto_triage`.

### 1.7. Xuất báo cáo CSV (`GET /api/jobs/{job_id}/candidates/export`)
- Bảng xếp hạng 20 cột, hỗ trợ lọc `?status=...`; chỉ chủ Job / Admin được xuất.
- `exporter.py` thêm UTF-8 BOM để Excel đọc đúng tiếng Việt, chống **CSV Formula Injection** (ô bắt đầu bằng `=`, `+`, `-`, `@`...) và giữ số `0` đầu của số điện thoại.

### 1.8. Xác thực, Phân quyền & Nhật ký
- **Đăng nhập**: Mật khẩu (băm `scrypt`), **OTP 2FA qua email** (6 chữ số, hết hạn 10 phút, tối đa 5 lần sai), **Google OAuth2** (xác minh ID token, có thể liên kết với tài khoản sẵn có).
- **Tài khoản**: Thiết lập Admin đầu tiên (`/api/auth/setup`, ràng buộc `ADMIN_EMAIL` nếu có), đăng ký, xác minh email, quên/đặt lại/đổi mật khẩu, xin nâng quyền `recruiter` (Admin duyệt).
- **Phiên**: JWT `HS256` (mặc định 480 phút) lưu trong cookie `HttpOnly` `cvm_session` + chống CSRF kiểu Double-Submit (`cvm_csrf` ↔ header `X-CSRF-Token`). Vẫn hỗ trợ header `Authorization: Bearer` cho client API. `token_version` cho phép thu hồi mọi phiên khi đổi mật khẩu / khóa tài khoản.
- **Chống lạm dụng**: Giới hạn đăng nhập sai (`LOGIN_MAX_FAILURES`, `LOGIN_LOCK_MINUTES`), giới hạn đăng ký theo giờ và giới hạn gửi email.
- **Audit Log** (`/api/audit-logs`, trang `/admin/audit`): ghi các thao tác quản trị người dùng, xóa Job, đổi trạng thái ứng viên, sàng lọc nhanh.

**Ma trận phân quyền:**

| Thao tác | `admin` | `recruiter` (chủ Job) | `recruiter` (Job người khác) | `viewer` (Ứng viên) |
| :--- | :---: | :---: | :---: | :---: |
| Xem danh sách / chi tiết Job | ✅ | ✅ | ✅ | ✅ |
| Tạo Job | ✅ | ✅ | ✅ | ❌ |
| Xóa Job | ✅ | ✅ | ❌ | ❌ |
| Nộp CV vào Job | ✅ | ✅ | ✅ | ✅ |
| Xem toàn bộ CV của Job | ✅ | ✅ | Chỉ CV của mình | Chỉ CV của mình |
| Xem ghi chú HR | ✅ | ✅ | ❌ | ❌ |
| Đổi trạng thái / Sàng lọc nhanh / Xuất CSV | ✅ | ✅ | ❌ | ❌ |
| Xóa CV | ✅ | ✅ | Chỉ CV của mình | Chỉ CV của mình |
| Quản lý người dùng & Audit Log | ✅ | ❌ | ❌ | ❌ |

---

## 2. Phân Tích Công Nghệ Sử Dụng

Kiến trúc hệ thống chia thành hai phần độc lập kết nối qua API RESTful:

```text
┌────────────────────────────────────────────────────────┐
│                   FRONTEND (frontend)                  │
│   Next.js 16 App Router / React 19 / Tailwind CSS v4   │
│           Proxy /api/* ──► BACKEND_URL                 │
└──────────────────────────┬─────────────────────────────┘
                           │ HTTP (Cookie HttpOnly + X-CSRF-Token)
                           ▼
┌────────────────────────────────────────────────────────┐
│                   BACKEND (FastAPI)                    │
│  Uvicorn / Pydantic / JWT + RBAC / Audit / PostgreSQL  │
└──────────┬──────────────────┬───────────────┬──────────┘
           │                  │               │
Local Model▼       OpenAI API ▼     Email     ▼
┌──────────────────────┐ ┌──────────────────┐ ┌──────────────────────┐
│ Sentence-Transformers│ │ OpenAI LLM/Vision│ │ Resend HTTPS API     │
│ (MiniLM-L12)         │ │ (OPENAI_MODEL)   │ │ hoặc SMTP (fallback) │
└──────────────────────┘ └──────────────────┘ └──────────────────────┘
```

### 2.1. Tech Stack Backend (`backend/app/`)

| Gói / Module | Vai trò |
| :--- | :--- |
| `main.py` | Entry point FastAPI (`lifespan` quản lý Connection Pool), CORS (cấu hình qua `CORS_ORIGINS`), gắn toàn bộ router và endpoint `/api/health`. |
| `api/` (`auth_routes.py`, `admin_routes.py`, `job_routes.py`, `candidate_routes.py`) | Tầng HTTP Routes cho xác thực, quản trị người dùng & nhật ký, quản lý JD & trọng số, tải CV & pipeline ứng viên. Handler upload dùng `def` đồng bộ để chạy trong threadpool. |
| `auth/` (`security.py`, `otp_store.py`, `user_store.py`) | Băm `scrypt`, JWT + `token_version`, cookie phiên & CSRF, `LoginThrottle`, mã OTP 2FA (`FOR UPDATE`) và quản lý tài khoản người dùng (`FOR UPDATE` bảo vệ LastAdmin). |
| `core/` (`db.py`, `permissions.py`, `audit.py`, `mailer.py`, `models.py`) | PostgreSQL 16 Connection Pool (`psycopg_pool`), dependency RBAC & quyền sở hữu Job/CV, Audit Log, gửi email (Resend HTTPS / SMTP) và Pydantic Schemas toàn hệ thống. |
| `document/` (`parser.py`, `ocr.py`, `extractor.py`) | Đọc tệp PDF/DOCX/TXT/MD (`pdfplumber`, `python-docx`), render PDF scan không lớp text sang PNG ngay trong RAM (`pypdfium2` + `Pillow`), OCR qua OpenAI Vision và bóc tách JSON có cấu trúc (`ParsedJob`, `ParsedCV`) kèm `repair_json`. |
| `matching/` (`embeddings.py`, `matcher.py`, `safety.py`) | Mô hình Sentence-BERT đa ngôn ngữ nạp lười có khóa `threading.Lock`, thuật toán chấm điểm lai (Hybrid) tính lại tức thì theo trọng số vị trí, chống Prompt Injection (`<untrusted_document>`) và cảnh báo lệch điểm Embedding ↔ LLM. |
| `candidate/` (`interview.py`, `exporter.py`) | Sinh bộ câu hỏi phỏng vấn cá nhân hóa bằng OpenAI và xuất bảng xếp hạng ứng viên ra CSV chuẩn UTF-8 BOM chống Formula Injection. |
| `job/` (`storage.py`, `queue.py`) | Truy vấn PostgreSQL `JSONB` & Batch Update không N+1 (`jobs`, `candidates`, `list_candidates_by_managed_jobs`), hàng đợi xử lý CV bất đồng bộ (`upload_jobs` với `FOR UPDATE SKIP LOCKED`, retry, khôi phục việc treo) và quản lý schema qua Alembic (`backend/migrations/`). |
| `eval/` (`dataset.json`, `run_eval.py`) | Tập 30 cặp CV–JD song ngữ có nhãn cùng công cụ đo Spearman, AUC, quét trọng số $w$ và ngưỡng khớp kỹ năng. |

**Sentence-Transformers (`paraphrase-multilingual-MiniLM-L12-v2`)**: mô hình Sentence-BERT đa ngôn ngữ (~470MB), hiểu đồng thời tiếng Việt và tiếng Anh, chạy suy luận trên CPU — không cần GPU.

**Lược đồ dữ liệu PostgreSQL 16 (JSONB & TIMESTAMPTZ):**

```mermaid
erDiagram
    users ||--o{ jobs : "owner_id"
    users ||--o{ candidates : "owner_id"
    users ||--o{ upload_jobs : "owner_id"
    jobs ||--o{ candidates : "job_id"
    jobs ||--o{ upload_jobs : "job_id"
    users ||--o{ audit_logs : "actor_id"
    users {
        TEXT id PK
        TEXT email UK
        TEXT role "admin | recruiter | viewer"
        TEXT password_hash
        TEXT google_sub UK
        BOOLEAN is_active
        INTEGER token_version
        BOOLEAN email_verified
        TIMESTAMPTZ recruiter_requested_at
    }
    jobs {
        TEXT id PK
        TEXT title
        TEXT raw_text
        JSONB parsed_json "ParsedJob"
        INTEGER embedding_weight "0..100"
        TEXT owner_id FK
        TIMESTAMPTZ created_at
    }
    candidates {
        TEXT id PK
        TEXT job_id FK
        TEXT filename
        JSONB parsed_json "ParsedCV"
        JSONB match_json "MatchResult"
        JSONB interview_guide_json "InterviewGuide"
        TEXT owner_id FK
        TEXT status "new | shortlisted | interview | hired | rejected"
        TEXT recruiter_note
        TIMESTAMPTZ created_at
    }
    audit_logs {
        TEXT id PK
        TEXT actor_id
        TEXT actor_email
        TEXT action
        TEXT target_id
        TEXT detail
        TIMESTAMPTZ created_at
    }
    email_otps {
        TEXT email PK
        TEXT code_hash
        TIMESTAMPTZ expires_at
        INTEGER attempts
    }
    upload_jobs {
        TEXT id PK
        TEXT job_id FK
        TEXT owner_id
        TEXT filename
        BYTEA content "Xóa về NULL ngay khi xong"
        TEXT status "queued | processing | done | failed"
        INTEGER attempts
        TEXT error
        TEXT candidate_id
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }
```

### 2.2. Tech Stack Frontend (`frontend/`)

- **Next.js 16 (App Router, Turbopack) & React 19 + TypeScript**: Tách biệt khu vực người dùng (`/jobs`, `/jobs/new`, `/jobs/[id]`, `/account`), khu quản trị (`/admin`, `/admin/users`, `/admin/jobs`, `/admin/audit`) và trang xác thực (`/login` — gồm thiết lập Admin đầu tiên, đăng nhập, OTP, Google, đăng ký, xác minh email, quên mật khẩu).
- **Tailwind CSS v4 & CSS Variables**: Bảng màu sáng/tối qua thuộc tính `data-theme` trên `<html>`, chuyển đổi bằng `ThemeToggle` với script khởi tạo trước render để tránh nháy màn hình.
- **Proxy cùng origin (`/api/*`)**: `next.config.ts` chuyển tiếp mọi yêu cầu `/api/*` tới `BACKEND_URL` (mặc định `http://127.0.0.1:8000`), nên trình duyệt không gặp CORS và cookie phiên hoạt động cùng origin.
- **Quản lý phiên (`lib/api.ts`, `AuthProvider`, `useGuard`)**: Token nằm trong cookie `HttpOnly` (JavaScript không đọc được → XSS không lấy cắp được token); `api.ts` tự gắn header `X-CSRF-Token` cho request ghi, dọn token cũ trong `localStorage`, và gọi handler khi gặp `401`. `useGuard` chặn truy cập trang ở client (bên cạnh kiểm tra bắt buộc ở server).

---

## 3. Giải Thích Luồng Hoạt Động (System Flows)

### 3.1. Luồng Đăng nhập (Password + OTP 2FA)

```mermaid
sequenceDiagram
    autonumber
    actor U as Người dùng
    participant FE as Frontend
    participant BE as Backend (auth_routes)
    participant DB as PostgreSQL
    participant Mail as Resend / SMTP

    U->>FE: Nhập email + mật khẩu
    FE->>BE: POST /api/auth/login
    BE->>BE: Kiểm tra login_throttle (chống brute-force)
    BE->>DB: Lấy user, so khớp scrypt
    alt Bật REQUIRE_LOGIN_OTP
        BE->>DB: issue_otp (lưu HMAC mã 6 số, hết hạn 10 phút)
        BE->>Mail: Gửi mã OTP
        BE-->>FE: otp_required + otp_token tạm thời
        U->>FE: Nhập mã OTP
        FE->>BE: POST /api/auth/otp/verify
        BE->>DB: verify_and_consume_otp (tối đa 5 lần sai)
    end
    BE-->>FE: Set-Cookie cvm_session (HttpOnly) + cvm_csrf
    FE-->>U: Chuyển tới /jobs (hoặc /admin)
```

---

### 3.2. Luồng Tạo mới Vị trí Tuyển dụng (Job Creation Flow)

```mermaid
sequenceDiagram
    autonumber
    actor Recruiter as Nhà Tuyển Dụng
    participant FE as Frontend (UI)
    participant BE as Backend (FastAPI)
    participant parser as parser.py / ocr.py
    participant LLM as OpenAI API
    participant DB as PostgreSQL Database

    Recruiter->>FE: Dán văn bản JD hoặc upload file
    FE->>BE: POST /api/jobs hoặc /api/jobs/upload (cookie + CSRF)
    BE->>BE: require_writer (chỉ admin / recruiter)
    alt Là upload file
        BE->>parser: Trích xuất text (PDF/DOCX/TXT/MD, OCR nếu là ảnh)
        parser-->>BE: Nội dung text thô của JD
    end
    BE->>LLM: Gửi text JD kèm System Prompt (yêu cầu JSON)
    LLM-->>BE: JSON đã cấu trúc hóa (ParsedJob)
    BE->>DB: Lưu title, raw_text, parsed_json, owner_id
    DB-->>BE: Job ID
    BE-->>FE: JobOut
    FE-->>Recruiter: Chuyển tới trang chi tiết Job
```

---

### 3.3. Luồng Phân tích & Chấm điểm CV (CV Upload & Matching Flow)
Đây là luồng xử lý phức tạp nhất, kết hợp phân tích LLM và so khớp ngữ nghĩa cục bộ:

```mermaid
sequenceDiagram
    autonumber
    actor User as Nhà Tuyển Dụng / Ứng viên
    participant FE as Frontend UI
    participant BE as FastAPI Backend
    participant Parser as Parser / OCR
    participant LLM as OpenAI API
    participant LocalModel as Model Embedding (Local)
    participant DB as PostgreSQL DB

    User->>FE: Chọn Job & upload các file CV
    FE->>BE: POST /api/jobs/{job_id}/candidates
    BE->>DB: Kiểm tra định dạng/kích thước & lưu vào bảng `upload_jobs` (status = queued)
    BE-->>FE: HTTP 202 Accepted { uploads[] }

    par Worker nền (`FOR UPDATE SKIP LOCKED`) xử lý song song
        DB->>BE: Claim bản ghi `queued` -> `processing`
        BE->>Parser: File CV (PDF/DOCX/TXT/Ảnh)
        Parser-->>BE: Văn bản thô
        BE->>LLM: Trích xuất CV (bọc `<untrusted_document>`)
        LLM-->>BE: JSON ParsedCV
        BE->>LocalModel: Fuzzy skill overlap (ngưỡng 0.62) & Cosine CV-JD
        LocalModel-->>BE: Embedding Score & kỹ năng khớp/thiếu
        BE->>LLM: ParsedCV + ParsedJob + kỹ năng khớp/thiếu
        LLM-->>BE: JSON đánh giá (LLM Score, nhận xét)
        Note over BE: Final Score = w * Embedding + (1 - w) * LLM<br/>Quét cảnh báo Prompt Injection & Lệch điểm
        BE->>DB: Lưu candidate & cập nhật `upload_jobs` (status = done, content = NULL)
    and Giao diện theo dõi tiến độ
        FE->>BE: Polling GET /api/jobs/{job_id}/uploads
        BE-->>FE: Tiến độ từng file (queued / processing / done / failed)
    end

    FE->>BE: GET /api/jobs/{job_id}/candidates
    Note over BE: Chủ Job / Admin: toàn bộ CV<br/>Người khác: chỉ CV của mình, ẩn recruiter_note
    BE-->>FE: Danh sách xếp hạng theo Final Score
```

---

### 3.4. Luồng Pipeline & Sàng lọc nhanh

```mermaid
stateDiagram-v2
    [*] --> new: Nộp CV
    new --> shortlisted: HR chọn / Auto-triage (điểm >= ngưỡng Shortlist)
    new --> rejected: HR chọn / Auto-triage (điểm < ngưỡng Từ chối)
    shortlisted --> interview: HR mời phỏng vấn
    interview --> hired: Trúng tuyển
    interview --> rejected: Không đạt
    shortlisted --> rejected
    hired --> [*]
    rejected --> [*]
```

> Auto-triage chỉ tác động lên hồ sơ `new`. Mọi thay đổi thủ công đều đi qua `PATCH /api/candidates/{id}` (có thể kèm email thông báo) và được ghi Audit Log. HR có thể chuyển giữa các trạng thái bất kỳ; sơ đồ trên chỉ thể hiện luồng thông thường.

---

### 3.5. Luồng Khôi phục Ngoại tuyến (Offline Fallback Flow)

```mermaid
graph TD
    A[Bắt đầu tính độ tương thích CV-JD] --> B{Mô hình Embedding local có hoạt động?}
    B -- Có --> C[Fuzzy Skill Match bằng Sentence-BERT]
    C --> D[Profile Similarity bằng Cosine]
    D --> E[Embedding Score = 0.6 * Skill + 0.4 * Profile]
    B -- "Không (mất mạng lần đầu, thiếu torch...)" --> F[So khớp từ khóa chính xác, không phân biệt hoa thường]
    F --> G[Embedding Score = % kỹ năng trùng khớp hoàn toàn]
    E --> H[Gửi kết quả làm căn cứ để OpenAI chấm LLM Score]
    G --> H
    H --> I[Final Score = 0.4 * Embedding + 0.6 * LLM]
    I --> J{LLM có trả recommendation?}
    J -- Không --> K[Suy ra khuyến nghị theo ngưỡng 90 / 75 / 50]
    J -- Có --> L[Lưu kết quả]
    K --> L
```

Trạng thái mô hình có thể kiểm tra qua `GET /api/health` (`embedding_model_available`).

---

## 4. Đánh Giá Hệ Thống & Đề Xuất Nâng Cấp

### 4.1. Điểm mạnh hiện tại
1. **Triển khai linh hoạt (Docker & Hybrid Dev)**: Đóng gói trọn bộ PostgreSQL 16 + FastAPI + Next.js qua `docker-compose.yml` và `Makefile`, đồng thời hỗ trợ chế độ Hybrid Dev (chỉ chạy Postgres trong Docker) để hot-reload cực nhanh.
2. **Ghi đồng thời an toàn trên PostgreSQL 16**: Sử dụng `psycopg_pool`, lưu trữ `JSONB`, khóa dòng `SELECT ... FOR UPDATE` chống race-condition cho OTP 2FA & LastAdmin, cập nhật Batch SQL không bị N+1 query, quản lý schema qua Alembic.
3. **Chi phí vận hành thấp & Tùy biến trọng số**: Điểm đối chiếu ngữ nghĩa tính miễn phí trên CPU local; HR có thể kéo thanh trượt trọng số (`embedding_weight`) xếp hạng lại ứng viên tức thì mà không gọi lại LLM.
4. **Bảo mật đa lớp**: Cookie `HttpOnly` + CSRF, OTP 2FA, Google OAuth, thu hồi phiên qua `token_version`, chống brute-force, phân quyền theo vai trò **và** quyền sở hữu, Audit Log.
5. **Hỗ trợ quy trình tuyển dụng trọn vòng**: Pipeline trạng thái, ghi chú HR, email thông báo, sàng lọc nhanh có xác nhận của con người, sinh câu hỏi phỏng vấn cá nhân hóa (`interview.py`), xuất CSV, so sánh ứng viên.
6. **Kiểm thử tự động độc lập**: Bộ test `backend/tests/` chạy trên database kiểm thử riêng `cv_matcher_test`, giả lập LLM và embedding nên không cần mạng hay API key.

### 4.2. Hạn chế & Đề xuất kiến trúc tương lai (Production-Ready)

| Vấn đề hiện tại | Ảnh hưởng | Đề xuất nâng cấp |
| :--- | :--- | :--- |
| **Chưa tìm kiếm ứng viên chéo** | Khó tái sử dụng ứng viên của Job này cho Job khác. | Bật extension **`pgvector`** ngay trên PostgreSQL 16 sẵn có để lưu vector toàn bộ CV và tìm kiếm ngữ nghĩa xuyên suốt các vị trí. |
| **Bộ giới hạn tần suất lưu trong bộ nhớ** | `LoginThrottle` reset khi khởi động lại và không chia sẻ giữa nhiều worker/instance. | Lưu bộ đếm vào Redis hoặc bảng PostgreSQL khi chạy nhiều worker. |
| ~~PDF scan (không có lớp text) chưa đọc được~~ **(đã xử lý)** | — | Render từng trang PDF scan sang PNG trong RAM bằng `pypdfium2` (~144 DPI, tối đa `OCR_MAX_PDF_PAGES=10` trang, kẹp cạnh dài `2048px`) rồi chuyển qua OpenAI Vision OCR. |
| ~~Xử lý đồng bộ (Synchronous loop)~~ **(đã xử lý)** | — | Hàng đợi bất đồng bộ trên PostgreSQL (`upload_jobs`, HTTP 202 + worker `FOR UPDATE SKIP LOCKED`, retry lỗi tạm thời, tự khôi phục việc treo, polling tiến độ từng file). |
| ~~Prompt injection từ nội dung CV~~ **(đã xử lý)** | — | Bọc `<untrusted_document>`, lọc ký tự tàng hình, quét heuristic EN/VI và cảnh báo lệch điểm Embedding ↔ LLM (`safety.py`). |
| ~~Lưu trữ SQLite dạng tệp~~ **(đã xử lý)** | — | Chuyển toàn bộ sang **PostgreSQL 16** (`psycopg` v3 + Connection Pool + Alembic migration). |
| ~~Không hỗ trợ CV dạng ảnh~~ **(đã xử lý)** | — | OCR bằng OpenAI Vision cho `.png`, `.jpg`, `.jpeg`, `.webp` (`ocr.py`). |
| ~~Thiếu xác thực & phân quyền~~ **(đã xử lý)** | — | Cookie `HttpOnly` + CSRF, OTP 2FA, Google OAuth2, RBAC 3 vai trò + quyền sở hữu Job/CV, Audit Log. |
| ~~Thiếu công cụ quản lý ứng viên~~ **(đã xử lý)** | — | Pipeline trạng thái, ghi chú HR, email thông báo, sàng lọc nhanh, bộ câu hỏi phỏng vấn AI, xuất CSV. |

### 4.3. Lưu ý kỹ thuật còn lại
- Nhãn khuyến nghị fallback ("Rất phù hợp") ngắn hơn nhãn mặc định từ LLM ("Rất phù hợp - nên phỏng vấn"); frontend đã chuẩn hóa qua `ratingOf` nhưng CSV xuất ra vẫn giữ nguyên chuỗi gốc từ `match_json`.
