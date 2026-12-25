# CHƯƠNG 4. THIẾT KẾ HỆ THỐNG

Chương này trình bày kiến trúc tổng thể của hệ thống **CV-JD Matcher**, cấu trúc tổ chức mã nguồn theo tầng, thiết kế chi tiết từng module phía Backend và Frontend, sơ đồ thực thể – liên kết (*Entity-Relationship Diagram* — ERD), danh sách đầy đủ các điểm cuối *REST API*, và phân tích các quyết định thiết kế trọng tâm.

---

## 4.1. Kiến trúc tổng thể và cấu trúc thư mục

Hệ thống được triển khai theo kiến trúc ba tầng gồm **Frontend (Next.js 16)**, **Backend API + Worker nền (FastAPI)** và **Cơ sở dữ liệu (PostgreSQL 16)**, giao tiếp với ba dịch vụ ngoài qua HTTPS/SMTP (`docker-compose.yml:1-67`). Hình 4.1 minh họa luồng tương tác tổng thể giữa các thành phần.

```mermaid
flowchart TB
    Browser["Trình duyệt người dùng"]

    subgraph FE["Container frontend (Next.js 16, cổng 3000)"]
        UI["App Router Pages & React 19 UI"]
        Proxy["Rewrite Proxy /api/*"]
        UI --> Proxy
    end

    subgraph BE["Container backend (FastAPI, cổng 8000)"]
        API["REST API Routers (auth, users, audit, jobs, candidates)"]
        Auth["auth & permissions (JWT, HttpOnly, CSRF, RBAC)"]
        Doc["document (parser, ocr, extractor)"]
        Match["matching (embeddings MiniLM, matcher, safety)"]
        Cand["candidate (interview, exporter)"]
        Queue["job/queue (Worker nền UPLOAD_WORKERS=2)"]
        Store["job/storage & core/db (psycopg_pool)"]

        API --> Auth
        API --> Doc
        API --> Cand
        API --> Store
        API --> Queue
        Queue --> Doc
        Queue --> Match
        Queue --> Store
    end

    subgraph DB["Container db (PostgreSQL 16, cổng 5432)"]
        PG[("6 bảng: users, jobs, candidates,<br/>audit_logs, email_otps, upload_jobs")]
    end

    subgraph EXT["Dịch vụ bên ngoài"]
        OAI["OpenAI API (LLM + Vision OCR)"]
        GOOG["Google OAuth 2.0"]
        MAIL["Resend HTTPS API / SMTP"]
    end

    Browser -->|HTTPS/HTTP same-origin| UI
    Proxy -->|HTTP nội bộ| API
    Store -->|psycopg v3 pool| PG
    Doc --> OAI
    Match --> OAI
    Cand --> OAI
    Auth --> GOOG
    API --> MAIL
```

*Hình 4.1. Sơ đồ kiến trúc tổng thể hệ thống CV-JD Matcher.*

Từ Hình 4.1 có thể thấy trình duyệt **không** gọi trực tiếp vào FastAPI mà luôn đi qua *rewrite proxy* `/api/:path*` của Next.js (`frontend/next.config.ts:19-21`). Cách bố trí này đảm bảo tính đồng nhất nguồn gốc (*same-origin*) cho cookie phiên `HttpOnly` và đơn giản hóa cấu hình mạng khi đóng gói bằng Docker Compose.

Cấu trúc thư mục chính của kho mã nguồn được tổ chức tách biệt rõ ràng:

```text
cv-jd-matcher/
├── backend/
│   ├── app/
│   │   ├── main.py          # Khởi tạo FastAPI, lifespan, CORS, healthcheck
│   │   ├── api/             # 4 file router (auth, admin, job, candidate)
│   │   ├── auth/            # security.py, user_store.py, otp_store.py
│   │   ├── core/            # db.py, models.py, permissions.py, audit.py, mailer.py
│   │   ├── document/        # parser.py, ocr.py, extractor.py
│   │   ├── matching/        # embeddings.py, matcher.py, safety.py
│   │   ├── job/             # storage.py, queue.py
│   │   └── candidate/       # interview.py, exporter.py
│   ├── migrations/versions/ # 3 bản Alembic migration
│   ├── eval/                # dataset.json, run_eval.py, scores.json
│   ├── scripts/             # migrate_sqlite_to_postgres.py
│   └── tests/               # 21 file pytest (188 hàm test)
├── frontend/
│   └── src/
│       ├── app/             # App Router: /login, /(app)/*, /admin/*
│       ├── components/      # Thành phần giao diện tái sử dụng
│       └── lib/             # api.ts, auth.tsx, jobs.ts, admin.ts, types.ts, useGuard.ts
├── docker/postgres/         # Script khởi tạo database kiểm thử
├── docker-compose.yml       # Điều phối 3 container: db, backend, frontend
└── Makefile                 # Bảng lệnh tự động hóa dev/migrate/test/docker
```

---

## 4.2. Thiết kế các module Backend và Frontend

### 4.2.1. Các module phía Backend (`backend/app/`)

Bảng 4.1 tổng hợp phân chia trách nhiệm của 7 gói module phía Backend.

| Gói | Các tệp chính | Trách nhiệm thiết kế |
|---|---|---|
| `core` | `db.py`, `models.py`, `permissions.py`, `audit.py`, `mailer.py` | Hạ tầng dùng chung: quản lý `ConnectionPool` và giao dịch PostgreSQL, định nghĩa toàn bộ schema Pydantic, xác thực JWT/cookie/CSRF & phân quyền RBAC, ghi nhật ký kiểm toán và gửi email qua Resend/SMTP. |
| `auth` | `security.py`, `user_store.py`, `otp_store.py` | Băm mật khẩu `scrypt`, ký/giải mã JWT theo `purpose`, `LoginThrottle` (Redis sliding-window có fallback RAM) chống đoán mật khẩu, thao tác bảng `users` có khóa tư vấn/khóa dòng và quản lý vòng đời mã OTP 2FA. |
| `document` | `parser.py`, `ocr.py`, `extractor.py` | Chuyển đổi đa định dạng tệp (`.pdf`, `.docx`, `.txt`, `.md`, ảnh) thành văn bản thuần; tự fallback OCR (`pypdfium2` + OpenAI Vision, hỗ trợ `OCR_DETAIL`) khi PDF không có lớp text; trích xuất JSON có cấu trúc kèm `repair_json` và hook `pii.mask_if_enabled`. |
| `matching` | `embeddings.py`, `matcher.py`, `safety.py`, `pii.py`, `talent_pool.py` | Tải lười mô hình `paraphrase-multilingual-MiniLM-L12-v2` (cache LRU 512 mục), tính tương đồng ngữ nghĩa và khớp kỹ năng bắt buộc/ưu tiên; kết hợp điểm Hybrid đồng nhất nhãn `recommendation`; phát hiện *Prompt Injection*; ẩn danh PII và gợi ý ứng viên chéo JD (*Talent Pool*). |
| `job` | `storage.py`, `queue.py`, `object_storage.py` | Lớp truy cập dữ liệu PostgreSQL tối ưu (không N+1, `UNNEST` Batch UPDATE), hàng đợi upload CV bất đồng bộ (`FOR UPDATE SKIP LOCKED`) và lưu trữ tệp CV gốc tương thích S3/MinIO (tự tạo bucket, tách `S3_PUBLIC_ENDPOINT_URL` cho presigned URL). |
| `candidate` | `interview.py`, `exporter.py` | Sinh bộ câu hỏi phỏng vấn cá nhân hóa (5–8 câu) bằng OpenAI và xuất báo cáo CSV UTF-8 có BOM chống *Formula Injection*. |
| `api` | `auth_routes.py`, `admin_routes.py`, `job_routes.py`, `candidate_routes.py` | Tiếp nhận yêu cầu HTTP, kiểm tra quyền qua *dependency injection* (`Depends`), điều phối các module nghiệp vụ và trả mã trạng thái HTTP phù hợp. |

*Bảng 4.1. Phân chia module và trách nhiệm phía Backend.*

### 4.2.2. Các module phía Frontend (`frontend/src/`)

Bảng 4.2 mô tả cấu trúc tầng giao diện Next.js 16 (App Router).

| Đường dẫn | Thành phần tiêu biểu | Vai trò |
|---|---|---|
| `src/app/` | `login/page.tsx`, `(app)/jobs/page.tsx`, `(app)/jobs/new/page.tsx`, `(app)/jobs/[id]/page.tsx`, `(app)/account/page.tsx`, `admin/*` | Các trang giao diện theo route: đăng nhập/đăng ký/2FA/xác minh email, bảng điều khiển vị trí, tạo JD, chi tiết & sàng lọc ứng viên, tài khoản cá nhân và khu vực quản trị (`users`, `jobs`, `audit`). |
| `src/components/` | `auth/AuthStepViews.tsx`, `jobs/CandidateCard.tsx`, `jobs/CandidateDetailPanel.tsx`, `jobs/CandidateBatchPanels.tsx`, `jobs/CandidateCompareModal.tsx`, `jobs/DropZone.tsx`, `GoogleButton.tsx` | Các khối giao diện tương tác: biểu mẫu xác thực đa bước, kéo-thả CV, thẻ ứng viên, ngăn chi tiết, so sánh ứng viên, sàng lọc & gửi email hàng loạt. |
| `src/lib/` | `api.ts`, `auth.tsx`, `jobs.ts`, `admin.ts`, `types.ts`, `useGuard.ts` | Tầng client API gắn `X-CSRF-Token`, quản lý ngữ cảnh xác thực (`AuthProvider`), hàm gọi API nghiệp vụ, định nghĩa kiểu TypeScript và hook bảo vệ route theo vai trò. |

*Bảng 4.2. Phân chia cấu trúc thư mục và trách nhiệm phía Frontend.*

---

## 4.3. Thiết kế cơ sở dữ liệu

### 4.3.1. Sơ đồ thực thể – liên kết (ERD)

Hình 4.2 trình bày sơ đồ ERD của 6 bảng PostgreSQL được định nghĩa tại `backend/app/job/storage.py:24-112` và đồng bộ với 3 bản Alembic migration tại `backend/migrations/versions/`.

```mermaid
erDiagram
    users {
        text id PK
        text email UK
        text name
        text role
        text password_hash
        text google_sub UK
        boolean is_active
        timestamptz created_at
        timestamptz recruiter_requested_at
        integer token_version
        boolean email_verified
    }

    jobs {
        text id PK
        text title
        text raw_text
        jsonb parsed_json
        timestamptz created_at
        text owner_id
        integer embedding_weight
    }

    candidates {
        text id PK
        text job_id FK
        text filename
        jsonb parsed_json
        jsonb match_json
        timestamptz created_at
        text owner_id
        text status
        text recruiter_note
        jsonb interview_guide_json
        text last_notified_status
        timestamptz last_notified_at
        text storage_key
        timestamptz consent_at
        jsonb embedding_json
    }

    upload_jobs {
        text id PK
        text job_id FK
        text owner_id
        text filename
        bytea content
        text status
        integer attempts
        text error
        text candidate_id
        timestamptz created_at
        timestamptz updated_at
    }

    audit_logs {
        text id PK
        text actor_id
        text actor_email
        text action
        text target_id
        text target_label
        text detail
        timestamptz created_at
    }

    email_otps {
        text email PK
        text code_hash
        timestamptz expires_at
        integer attempts
        timestamptz created_at
    }

    jobs ||--o{ candidates : "chứa (ON DELETE CASCADE)"
    jobs ||--o{ upload_jobs : "hàng đợi (ON DELETE CASCADE)"
    users ||--o{ jobs : "tạo (logic owner_id)"
    users ||--o{ candidates : "nộp (logic owner_id)"
    users ||--o{ audit_logs : "thực hiện (logic actor_id)"
```

*Hình 4.2. Sơ đồ thực thể – liên kết (ERD) cơ sở dữ liệu PostgreSQL.*

Lưu ý trong thiết kế lược đồ thực tế: chỉ có hai khóa ngoại cứng ở mức PostgreSQL là `candidates.job_id -> jobs.id` và `upload_jobs.job_id -> jobs.id` (đều cấu hình `ON DELETE CASCADE`, `backend/app/job/storage.py:53, 98`). Các cột `owner_id` và `actor_id` không đặt ràng buộc khóa ngoại cứng nhằm giữ tính độc lập dữ liệu lịch sử khi nhập/xuất hoặc thay đổi bảng `users` (ví dụ `audit_logs` vẫn giữ nguyên `actor_email`).

### 4.3.2. Mô tả chi tiết các bảng

Bảng 4.3 tóm tắt khóa chính, chỉ mục và ràng buộc quan trọng của từng bảng.

| Bảng | Khóa chính | Chỉ mục (Indexes) | Ràng buộc & Lưu trữ đáng chú ý |
|---|---|---|---|
| `users` | `id` (`TEXT`) | Tự động tạo trên `email` (UNIQUE), `google_sub` (UNIQUE) | `CHECK (role IN ('admin', 'recruiter', 'viewer'))`; `token_version` tăng mỗi khi đổi mật khẩu để thu hồi JWT cũ. |
| `jobs` | `id` (`TEXT`) | `idx_jobs_created_at`, `idx_jobs_owner_id` | `parsed_json` kiểu `JSONB`; `embedding_weight` mặc định `40`. |
| `candidates` | `id` (`TEXT`) | `idx_candidates_job_id`, `idx_candidates_job_owner`, `idx_candidates_job_status` | `parsed_json`, `match_json`, `interview_guide_json` kiểu `JSONB`; `status` mặc định `'new'`; theo dõi gửi email qua `last_notified_status` và `last_notified_at`. |
| `upload_jobs` | `id` (`TEXT`) | `idx_upload_jobs_job_id`, `idx_upload_jobs_status` | `CHECK (status IN ('queued', 'processing', 'done', 'failed'))`; cột `content` kiểu `BYTEA` được gán `NULL` ngay khi xử lý xong hoặc thất bại (`queue.py:134`) để tiết kiệm dung lượng. |
| `audit_logs` | `id` (`TEXT`) | `idx_audit_logs_created_at`, `idx_audit_logs_action_created_at` | Lưu bất biến mọi thao tác nhạy cảm (`admin.setup`, `user.role_change`, `job.delete`, `candidate.auto_triage`...). |
| `email_otps` | `email` (`TEXT`) | `idx_email_otps_expires_at` | `code_hash` lưu HMAC-SHA256 của mã OTP gắn với email; ghi đè bằng `UPSERT` khi cấp lại mã mới (`otp_store.py:29-39`). |

*Bảng 4.3. Mô tả chi tiết các bảng cơ sở dữ liệu PostgreSQL.*

---

## 4.4. Thiết kế giao diện lập trình ứng dụng (REST API)

Bảng 4.4 liệt kê toàn bộ các endpoint HTTP do FastAPI cung cấp, phân theo **5 router nằm trong 4 tệp** (`admin_routes.py` chứa cả `users_router` và `audit_router`, được gắn tại `backend/app/main.py:60-64`).

| Nhóm | Phương thức & Đường dẫn | Quyền truy cập | Chức năng |
|---|---|---|---|
| System | `GET /api/health` | Công khai | Kiểm tra kết nối PostgreSQL và trạng thái mô hình Embedding. |
| Auth | `GET /api/auth/config` | Công khai | Trả về cấu hình màn hình đăng nhập (`setup_required`, `google_client_id`, `email_enabled`...). |
| Auth | `POST /api/auth/setup` | Công khai (khi chưa có user) | Tạo tài khoản quản trị viên đầu tiên. |
| Auth | `POST /api/auth/register` | Công khai (nếu bật) | Đăng ký tài khoản `viewer`, gửi email xác minh nếu có SMTP/Resend. |
| Auth | `POST /api/auth/verify-email` | Công khai | Xác minh email bằng JWT `verify_email` và đăng nhập ngay. |
| Auth | `POST /api/auth/resend-verification` | Công khai (có throttle) | Gửi lại email xác minh tài khoản. |
| Auth | `POST /api/auth/login` | Công khai (có throttle) | Đăng nhập email/mật khẩu; trả `otp_required=true` nếu bật 2FA. |
| Auth | `POST /api/auth/otp/verify` | Có `otp_token` | Xác thực mã OTP 6 chữ số bước 2 và cấp cookie phiên. |
| Auth | `POST /api/auth/otp/resend` | Có `otp_token` (throttle) | Gửi lại mã OTP đăng nhập. |
| Auth | `POST /api/auth/google` | Công khai | Đăng nhập / tự liên kết an toàn bằng Google ID token. |
| Auth | `POST /api/auth/google/link` | Đã đăng nhập | Liên kết tài khoản Google vào tài khoản hiện tại. |
| Auth | `POST /api/auth/forgot-password` | Công khai (có throttle) | Gửi email chứa liên kết đặt lại mật khẩu (hạn 30 phút). |
| Auth | `POST /api/auth/reset-password` | Công khai (có token) | Đặt lại mật khẩu mới bằng JWT `reset_password`. |
| Auth | `GET /api/auth/me` | Đã đăng nhập | Lấy thông tin người dùng hiện tại. |
| Auth | `POST /api/auth/change-password` | Đã đăng nhập | Tự đổi mật khẩu và cấp lại token với `token_version` mới. |
| Auth | `POST /api/auth/request-recruiter` | `viewer` | Gửi yêu cầu xin nâng quyền lên `recruiter`. |
| Auth | `POST /api/auth/logout` | Công khai | Xóa cookie `cvm_session` và `cvm_csrf`. |
| Admin | `GET /api/users` | `admin` | Liệt kê toàn bộ người dùng. |
| Admin | `POST /api/users` | `admin` | Tạo người dùng mới với vai trò tùy chọn. |
| Admin | `PATCH /api/users/{user_id}` | `admin` | Cập nhật tên, vai trò, khóa/mở khóa, đặt lại mật khẩu, duyệt `recruiter`. |
| Admin | `GET /api/audit-logs` | `admin` | Tra cứu nhật ký hoạt động (lọc theo `action`, `limit`). |
| Jobs | `POST /api/jobs` | `admin`, `recruiter` | Tạo JD từ văn bản thuần. |
| Jobs | `POST /api/jobs/upload` | `admin`, `recruiter` | Tạo JD từ tệp tin (PDF/DOCX/TXT/MD/ảnh). |
| Jobs | `GET /api/jobs` | Đã đăng nhập | Liệt kê vị trí kèm số lượng CV. |
| Jobs | `GET /api/jobs/{job_id}` | Đã đăng nhập | Xem chi tiết một vị trí tuyển dụng. |
| Jobs | `DELETE /api/jobs/{job_id}` | `admin` / chủ job | Xóa vị trí và cascade toàn bộ CV liên quan. |
| Jobs | `PATCH /api/jobs/{job_id}/weights` | `admin` / chủ job | Cập nhật `embedding_weight` và tính lại điểm hàng loạt. |
| Candidates | `POST /api/jobs/{job_id}/candidates` | Đã đăng nhập | Nộp nhiều CV (HTTP 202 async hoặc 200 inline, hỗ trợ `consent_accepted`). |
| Candidates | `GET /api/jobs/{job_id}/uploads` | Đã đăng nhập | Polling trạng thái xử lý hàng đợi CV của vị trí. |
| Candidates | `GET /api/jobs/{job_id}/uploads/stream` | Đã đăng nhập | Luồng SSE đẩy tiến độ hàng đợi upload CV theo thời gian thực. |
| Candidates | `GET /api/candidates/{candidate_id}/file` | Chủ CV / chủ job / `admin` | Cấp presigned URL tạm thời để xem/tải lại tệp CV gốc trên S3/MinIO. |
| Candidates | `GET /api/jobs/{job_id}/talent-pool` | `admin` / chủ job | Gợi ý ứng viên tiềm năng chéo từ các vị trí tuyển dụng khác theo vector embedding & kỹ năng. |
| Candidates | `GET /api/uploads/{upload_id}` | Chủ file / chủ job / `admin` | Kiểm tra trạng thái một tác vụ upload cụ thể. |
| Candidates | `GET /api/candidates/by-job` | `admin`, `recruiter` | Gom toàn bộ ứng viên theo `job_id` bằng 1 truy vấn cho Dashboard. |
| Candidates | `GET /api/jobs/{job_id}/candidates` | Đã đăng nhập | Xem ứng viên (chủ job/`admin` thấy tất cả; `viewer` chỉ thấy CV của mình). |
| Candidates | `GET /api/jobs/{job_id}/candidates/export` | `admin` / chủ job | Xuất bảng xếp hạng CSV chuẩn Excel tiếng Việt. |
| Candidates | `POST /api/jobs/{job_id}/candidates/auto-triage` | `admin` / chủ job | Phân loại tự động theo ngưỡng và gửi email hàng loạt. |
| Candidates | `PATCH /api/candidates/{candidate_id}` | `admin` / chủ job | Cập nhật trạng thái, ghi chú HR, tùy chọn gửi email đơn lẻ. |
| Candidates | `POST /api/candidates/{candidate_id}/interview-guide` | `admin` / chủ job | Sinh và lưu bộ câu hỏi phỏng vấn cá nhân hóa. |
| Candidates | `DELETE /api/candidates/{candidate_id}` | Chủ CV / chủ job / `admin` | Xóa một hồ sơ ứng viên. |

*Bảng 4.4. Danh sách các endpoint REST API của hệ thống.*

---

## 4.5. Phân tích các quyết định thiết kế trọng tâm

Bảng 4.5 phân tích các quyết định thiết kế đáng chú ý trong dự án theo cấu trúc vấn đề – giải pháp – ưu điểm – hạn chế – phương án thay thế.

| Quyết định thiết kế | Vấn đề giải quyết | Giải pháp đang dùng | Ưu điểm | Hạn chế | Phương án thay thế |
|---|---|---|---|---|---|
| **Hàng đợi trên PostgreSQL (`upload_jobs`)** | Tải lên nhiều CV cùng lúc gây timeout HTTP nếu chờ LLM/OCR xử lý đồng bộ. | Lưu file vào cột `BYTEA` với trạng thái `queued`, worker nền dùng `FOR UPDATE SKIP LOCKED` và giải phóng `content = NULL` sau khi xong (`backend/app/job/queue.py`). | Không cần triển khai thêm Redis/RabbitMQ; đảm bảo an toàn đa worker và tồn tại qua restart. | Chưa phù hợp khi số lượng tác vụ đồng thời rất lớn (hàng chục nghìn file/phút) do lưu `BYTEA` trong DB. | Celery + Redis, hoặc Object Storage (S3/MinIO) kết hợp message queue riêng. |
| **Lưu tách `embedding_score` và `llm_score` trong `JSONB`** | Nhà tuyển dụng muốn thay đổi mức ưu tiên giữa kỹ năng và đánh giá AI cho từng vị trí. | Lưu riêng hai điểm thành phần và cập nhật hàng loạt `final_score` bằng `UNNEST` (`backend/app/job/storage.py:194-237`). | Tái xếp hạng hàng trăm ứng viên trong một câu SQL duy nhất, không tốn thêm chi phí gọi OpenAI API. | Khi thay đổi công thức thành phần con của `embedding_score` vẫn phải chạy lại pipeline. | Gọi lại LLM mỗi khi đổi trọng số (chậm và tốn chi phí). |
| **Thu hồi phiên bằng `token_version`** | JWT thuần không có trạng thái nên khó vô hiệu hóa ngay khi người dùng đổi mật khẩu. | Tăng cột `users.token_version` khi đổi/đặt lại mật khẩu và đối chiếu với claim `ver` ở mỗi request (`permissions.py:31-33`). | Thu hồi toàn bộ token cũ tức thì mà không cần bảng blacklist trong Redis. | Mỗi request cần 1 truy vấn nhẹ đọc bảng `users` (tuy nhiên vẫn cần để kiểm tra `is_active` và `role`). | Danh sách đen token (*token denylist*) trên Redis. |
| **Tách bạch `viewer` khỏi dữ liệu nội bộ HR** | Ứng viên nộp CV không được phép xem nhận xét riêng hoặc bộ câu hỏi phỏng vấn của HR. | Trong `GET /api/jobs/{id}/candidates`, xóa trống `recruiter_note` và `interview_guide` khi người gọi không phải chủ job/`admin` (`candidate_routes.py:121-123`). | Đảm bảo riêng tư nghiệp vụ ngay tại tầng API, không phụ thuộc vào việc ẩn trên giao diện. | Cần duy trì quy tắc lọc nhất quán nếu bổ sung thêm endpoint trả thông tin ứng viên mới. | Tách thành hai bảng hoặc hai schema phản hồi Pydantic riêng biệt. |

*Bảng 4.5. Phân tích các quyết định thiết kế trọng tâm.*

---

## 4.6. Bảo vệ dữ liệu cá nhân và tuân thủ pháp lý

Trong quy trình xử lý hồ sơ ứng viên, hệ thống thu thập và xử lý trực tiếp nhiều trường dữ liệu cá nhân như họ tên, email, số điện thoại, địa điểm, quá trình làm việc và học vấn (`ParsedCV`). Nhằm đối chiếu với **Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15** [10] và **Nghị định 356/2025/NĐ-CP** [11] (có hiệu lực từ ngày `01/01/2026`, cũng như tổng quan quy định mới về chuyển dữ liệu xuyên biên giới của PwC Vietnam [12]), các khía cạnh thiết kế liên quan gồm:

- **Dữ liệu gửi tới bên thứ ba (xuyên biên giới):** Văn bản thô và dữ liệu JSON của CV/JD được gửi qua HTTPS tới API của **OpenAI** (máy chủ đặt ngoài lãnh thổ Việt Nam) [7] để trích xuất cấu trúc, OCR, chấm điểm và sinh câu hỏi phỏng vấn. Khi vận hành thực tế, tổ chức sử dụng hệ thống cần thực hiện đánh giá tác động chuyển dữ liệu cá nhân ra nước ngoài theo quy định tại [10], [11], [12].
- **Sự đồng ý và thông báo:** Người dùng/ứng viên cần được thông báo rõ mục đích xử lý tự động bằng AI và xác nhận đồng ý trước khi nộp CV lên hệ thống.
- **Thời hạn lưu trữ và quyền xóa:** Tệp nhị phân CV tạm trong `upload_jobs.content` được giải phóng (`NULL`) ngay sau khi xử lý xong; lịch sử `upload_jobs` được dọn tự động sau `UPLOAD_RETENTION_DAYS = 7` ngày. Hồ sơ trong `candidates` hỗ trợ xóa trực tiếp bởi chủ CV, chủ vị trí hoặc quản trị viên (`DELETE /api/candidates/{id}`).
- **Kiểm soát truy cập và bảo mật:** Dữ liệu nội bộ HR bị ẩn khỏi vai trò `viewer` tại API; khóa API và mật khẩu không được lưu trong kho mã nguồn hay tệp xuất CSV.
