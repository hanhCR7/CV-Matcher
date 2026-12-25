# Khảo sát kho mã nguồn CV-JD Matcher

Tài liệu này tổng hợp kết quả khảo sát toàn bộ kho mã nguồn phục vụ việc lập đề cương và viết báo cáo học thuật theo quy trình `/project-docs`. Mọi thông tin đều được đối chiếu trực tiếp từ mã nguồn kèm đường dẫn `đường/dẫn/file:dòng`.

---

## 1. Tổng quan công nghệ (Tech Stack)

### 1.1. Backend (`backend/requirements.txt`)
- **Framework Web:** FastAPI `0.115.0` (`backend/requirements.txt:2`), chạy trên Uvicorn `0.30.6` (`backend/requirements.txt:3`).
- **Xác thực dữ liệu & cấu hình:** Pydantic `2.9.2` (`backend/requirements.txt:4`), `python-dotenv==1.0.1` (`backend/requirements.txt:13`).
- **Cơ sở dữ liệu:** PostgreSQL 16 (`docker-compose.yml:3`), kết nối đồng bộ qua `psycopg[binary,pool]>=3.2,<4.0` (`backend/requirements.txt:18`), quản lý schema/migration bằng Alembic `>=1.13` (`backend/requirements.txt:19`).
- **Xử lý tài liệu & OCR:** `pdfplumber==0.11.4` (`backend/requirements.txt:7`), `pypdfium2>=4.18.0` (`backend/requirements.txt:8`), `Pillow>=10.0` (`backend/requirements.txt:9`), `python-docx==1.1.2` (`backend/requirements.txt:10`), `python-multipart==0.0.9` (`backend/requirements.txt:6`).
- **NLP / AI / Embedding:** `sentence-transformers==3.1.1` (`backend/requirements.txt:11`) với mô hình mặc định `paraphrase-multilingual-MiniLM-L12-v2` (`backend/app/matching/embeddings.py:21`), `numpy==1.26.4` (`backend/requirements.txt:12`), `openai==1.58.0` (`backend/requirements.txt:14`).
- **Bảo mật & tích hợp ngoài:** `PyJWT>=2.8` (`backend/requirements.txt:15`), `google-auth>=2.30` (`backend/requirements.txt:16`), `httpx<0.28.0` (`backend/requirements.txt:5`), `requests>=2.31` (`backend/requirements.txt:17`).
- **Kiểm thử:** `pytest>=8.0` (`backend/requirements-dev.txt:2`), với 21 file test (`backend/tests/test_*.py`) và 188 hàm `test_*`.

### 1.2. Frontend (`frontend/package.json`)
- **Framework:** Next.js `16.5.1` (`frontend/package.json:12`), React `19.3.1` (`frontend/package.json:13`), TypeScript `^5` (`frontend/package.json:24`).
- **Styling & build:** Tailwind CSS `4.3.3` (`frontend/package.json:23`), `@tailwindcss/turbopack: 4.3.3` (`frontend/package.json:17`), `output: "standalone"` (`frontend/next.config.ts:9`).
- **Giao tiếp API:** Reverse proxy rewrite `/api/:path*` → `${BACKEND_URL}/api/:path*` (`frontend/next.config.ts:19-21`), giúp trình duyệt luôn giao tiếp cùng origin (same-origin) với cookie HttpOnly + Double-Submit CSRF (`frontend/src/lib/api.ts:1-66`).
- **Linting:** ESLint `^10` (`frontend/package.json:21`), `eslint-config-next: 16.5.1` (`frontend/package.json:22`).

### 1.3. Hạ tầng & CI/CD
- **Container hóa:** `docker-compose.yml` gồm 3 dịch vụ: `db` (`postgres:16-alpine`, map cổng `5433:5432`), `backend` (Python `3.12-slim` + PyTorch CPU, cổng `8000`), `frontend` (Node `22-alpine` multi-stage standalone, cổng `3000`).
- **Tự động hóa tác vụ:** `Makefile` cung cấp lệnh hybrid dev (`make dev`), migration (`make migrate`), sao lưu (`make db-backup`), import dữ liệu SQLite cũ (`make import-sqlite`), kiểm thử (`make test`), đánh giá mô hình (`make eval`, `make eval-live`), và Docker (`make docker-up`).
- **CI:** `.github/workflows/ci.yml` chạy song song 2 job trên `ubuntu-latest`:
  - `backend`: PostgreSQL 16 service + Python 3.12 + PyTorch CPU + `pytest -c pytest.ini tests -q`.
  - `frontend`: Node 22 + `npm run lint` + `npx tsc --noEmit` + `npm run build`.

---

## 2. Điểm vào (Entry Points)

- **Backend API Server:** `backend/app/main.py` — khởi tạo FastAPI app (`version="1.0.0"`, dòng 50), lifecycle `_lifespan` (mở connection pool, chạy `storage.init_db()`, khởi động upload workers, dòng 25-35), cấu hình CORS không cho phép wildcard `*` (dòng 38-58), gắn 5 router (`auth_router`, `users_router`, `audit_router`, `jobs_router`, `candidates_router`, dòng 60-64), và endpoint kiểm tra sức khỏe `GET /api/health` (dòng 67-76).
- **Docker Backend Entrypoint:** `backend/docker/entrypoint.sh` — chạy `alembic upgrade head` rồi khởi chạy `uvicorn app.main:app --host 0.0.0.0 --port 8000`.
- **Frontend App Router:** `frontend/src/app/layout.tsx`, `frontend/src/app/page.tsx`, cùng các nhóm route:
  - Công khai/xác thực: `/login` (`frontend/src/app/login/page.tsx`).
  - Nghiệp vụ chính (`(app)`): `/jobs`, `/jobs/new`, `/jobs/[id]`, `/account`.
  - Quản trị (`/admin`): `/admin`, `/admin/users`, `/admin/jobs`, `/admin/audit`.
- **Script tiện ích & đánh giá:**
  - Di chuyển dữ liệu từ SQLite cũ sang PostgreSQL: `backend/scripts/migrate_sqlite_to_postgres.py`.
  - Đánh giá ngưỡng/trọng số bộ chấm điểm Hybrid: `backend/eval/run_eval.py` (trên tập `backend/eval/dataset.json`, kết quả live đã lưu tại `backend/eval/scores.json`).

---

## 3. Cấu trúc module Backend (`backend/app/`)

| Module / Gói | File | Vai trò chính |
|---|---|---|
| `core` | `db.py` (84 dòng) | ConnectionPool đồng bộ `psycopg_pool`, transaction context manager `get_conn()`, `ping()`. |
| `core` | `models.py` (302 dòng) | Toàn bộ Pydantic schema cho JD, CV, kết quả matching, phỏng vấn, upload queue, auth, audit log. |
| `core` | `permissions.py` (74 dòng) | Xác thực JWT (Bearer hoặc cookie HttpOnly + CSRF double-submit), phân quyền RBAC (`admin`, `recruiter`, `viewer`) và quyền sở hữu job/candidate. |
| `core` | `audit.py` (76 dòng) | Ghi và truy vấn nhật ký hoạt động (`audit_logs`) trên PostgreSQL. |
| `core` | `mailer.py` (203 dòng) | Gửi email xác minh, đặt lại mật khẩu, OTP 2FA, và thông báo trạng thái ứng viên qua Resend HTTPS API hoặc SMTP chuẩn. |
| `auth` | `security.py` (321 dòng) | Băm mật khẩu `scrypt`, ký/giải mã JWT theo `purpose` (`access`, `verify_email`, `reset_password`, `login_2fa`), cookie HttpOnly + CSRF, băm OTP HMAC-SHA256, `LoginThrottle` trong bộ nhớ. |
| `auth` | `user_store.py` (262 dòng) | CRUD `users`, khóa tư vấn `pg_advisory_xact_lock` khi tạo admin đầu tiên, khóa `FOR UPDATE` chống hạ quyền/khóa admin cuối cùng, `token_version` để thu hồi token ngay khi đổi mật khẩu. |
| `auth` | `otp_store.py` (80 dòng) | Sinh, lưu (UPSERT) và kiểm tra mã OTP 6 chữ số có hạn 10 phút, tối đa 5 lần thử với khóa `SELECT ... FOR UPDATE`. |
| `document` | `parser.py` (96 dòng) | Trích xuất văn bản thô từ `.pdf` (`pdfplumber`), `.docx` (`python-docx`, cả đoạn văn lẫn bảng), `.txt`, `.md`, ảnh (`.png/.jpg/.jpeg/.webp`) và tự động fallback OCR khi PDF không có lớp text. |
| `document` | `ocr.py` (140 dòng) | Render PDF scan sang PNG trong RAM bằng `pypdfium2` (tối đa `OCR_MAX_PDF_PAGES=10`, trần cạnh dài `2048px`) và gọi OpenAI Vision để chép nguyên văn tiếng Việt/Anh. |
| `document` | `extractor.py` (199 dòng) | Gọi OpenAI (`response_format={"type": "json_object"}`) kèm `repair_json` để trích xuất cấu trúc `ParsedCV` và `ParsedJob`. |
| `matching` | `embeddings.py` (102 dòng) | Tải lười (lazy-load + thread lock) `SentenceTransformer("paraphrase-multilingual-MiniLM-L12-v2")`, tính `cosine_similarity`, `semantic_similarity` và `skill_overlap_score` (ngưỡng mặc định `0.62`, có fallback khớp chuỗi chính xác nếu model không tải được). |
| `matching` | `matcher.py` (165 dòng) | Kết hợp điểm Hybrid `final_score = w * embedding_score + (1 - w) * llm_score` (mặc định `w = 0.4`, `embedding_score = 0.6 * skill_score + 0.4 * overall_semantic`), tính lại điểm khi đổi trọng số, gộp cảnh báo an toàn. |
| `matching` | `safety.py` (124 dòng) | 3 lớp phòng chống Prompt Injection & sai lệch điểm: `detect_injection` (regex + ký tự ẩn), `wrap_untrusted` (làm sạch + bọc thẻ `<untrusted_document>`), `divergence_warning` (cảnh báo khi `|Embedding - LLM| >= 35`). |
| `job` | `storage.py` (494 dòng) | Lớp truy cập dữ liệu PostgreSQL (JSONB/TIMESTAMPTZ, Batch UPDATE bằng `UNNEST`, LEFT JOIN chống N+1, `auto_triage_candidates`, `mark_candidates_notified`). |
| `job` | `queue.py` (280 dòng) | Hàng đợi upload CV bất đồng bộ lưu trên bảng `upload_jobs` (PostgreSQL `FOR UPDATE SKIP LOCKED`), worker nền (`UPLOAD_WORKERS=2`), tự retry lỗi tạm thời, tự khôi phục tác vụ treo và dọn bản ghi cũ; hỗ trợ chế độ `inline`. |
| `candidate` | `interview.py` (80 dòng) | Sinh bộ câu hỏi phỏng vấn cá nhân hóa (5–8 câu, gồm `category`, `question`, `why_ask`, `expected_signals`) qua OpenAI dựa trên CV, JD và kết quả đối chiếu. |
| `candidate` | `exporter.py` (134 dòng) | Xuất CSV xếp hạng ứng viên UTF-8 có BOM (tương thích Excel tiếng Việt), giữ số 0 đầu SĐT, chống CSV Formula Injection, lọc theo trạng thái nhưng giữ nguyên thứ hạng gốc. |
| `api` | `auth_routes.py` (484 dòng) | Thiết lập admin đầu tiên, đăng nhập/2FA OTP, đăng ký/xác minh email, quên/đặt lại mật khẩu, đổi mật khẩu, đăng xuất, yêu cầu nâng quyền `recruiter`, đăng nhập & liên kết Google OAuth. |
| `api` | `admin_routes.py` (144 dòng) | Quản lý người dùng (`GET/POST/PATCH /api/users`) và truy vấn nhật ký (`GET /api/audit-logs`), chỉ cho phép `admin`. |
| `api` | `job_routes.py` (126 dòng) | Tạo JD (text hoặc file), liệt kê, xem chi tiết, xóa job, điều chỉnh trọng số `embedding_weight` và tính lại điểm hàng loạt. |
| `api` | `candidate_routes.py` (436 dòng) | Nộp CV (async HTTP 202 / inline HTTP 200), polling trạng thái upload, lấy ứng viên gom theo job cho Dashboard, xem danh sách ứng viên, xuất CSV, phân loại tự động `auto-triage` + gửi email hàng loạt, cập nhật trạng thái/ghi chú HR, sinh câu hỏi phỏng vấn, xóa CV. |

---

## 4. Mô hình dữ liệu PostgreSQL (`backend/app/job/storage.py:24-112` & `backend/migrations/versions/`)

Hệ thống gồm **6 bảng** quản lý bởi 3 bản Alembic migration (`0001_initial_pg`, `0002_upload_jobs`, `0003_candidate_email_tracking`):

1. **`users`**: Tài khoản người dùng (`id`, `email` UNIQUE, `name`, `role` CHECK `admin|recruiter|viewer`, `password_hash`, `google_sub` UNIQUE, `is_active`, `created_at`, `recruiter_requested_at`, `token_version`, `email_verified`).
2. **`jobs`**: Vị trí tuyển dụng (`id`, `title`, `raw_text`, `parsed_json` JSONB, `created_at`, `owner_id`, `embedding_weight` mặc định 40). Index: `idx_jobs_created_at`, `idx_jobs_owner_id`.
3. **`candidates`**: Hồ sơ ứng viên đã chấm điểm (`id`, `job_id` FK → `jobs(id) ON DELETE CASCADE`, `filename`, `parsed_json` JSONB, `match_json` JSONB, `created_at`, `owner_id`, `status` mặc định `'new'`, `recruiter_note`, `interview_guide_json` JSONB, `last_notified_status`, `last_notified_at`). Index: `idx_candidates_job_id`, `idx_candidates_job_owner`, `idx_candidates_job_status`.
4. **`audit_logs`**: Nhật ký thao tác quản trị và nghiệp vụ nhạy cảm (`id`, `actor_id`, `actor_email`, `action`, `target_id`, `target_label`, `detail`, `created_at`). Index: `idx_audit_logs_created_at`, `idx_audit_logs_action_created_at`.
5. **`email_otps`**: Mã OTP đăng nhập 2FA tạm thời (`email` PK, `code_hash`, `expires_at`, `attempts`, `created_at`). Index: `idx_email_otps_expires_at`.
6. **`upload_jobs`**: Hàng đợi xử lý CV bất đồng bộ (`id`, `job_id` FK → `jobs(id) ON DELETE CASCADE`, `owner_id`, `filename`, `content` BYTEA, `status` CHECK `queued|processing|done|failed`, `attempts`, `error`, `candidate_id`, `created_at`, `updated_at`). Index: `idx_upload_jobs_job_id`, `idx_upload_jobs_status`.

---

## 5. Danh sách các luồng hoạt động chính

1. **Thiết lập quản trị viên đầu tiên** (`POST /api/auth/setup` → `pg_advisory_xact_lock`).
2. **Đăng ký, xác minh email và đăng nhập (có/không 2FA OTP)** (`POST /api/auth/register`, `verify-email`, `login`, `otp/verify`, `otp/resend`).
3. **Đăng nhập và liên kết Google OAuth** (`POST /api/auth/google`, `google/link`).
4. **Quên mật khẩu và đặt lại mật khẩu / đổi mật khẩu & thu hồi token** (`forgot-password`, `reset-password`, `change-password`).
5. **Tạo vị trí tuyển dụng (JD) từ văn bản hoặc file** (`POST /api/jobs`, `POST /api/jobs/upload` → `parser` → `ocr` nếu scan → `extractor` → `storage`).
6. **Tải lên và chấm điểm CV bất đồng bộ qua hàng đợi** (`POST /api/jobs/{id}/candidates` trả HTTP 202 → worker nền `FOR UPDATE SKIP LOCKED` → `parser`/`ocr` → `extractor` → `matcher` + `embeddings` + `safety` → lưu `candidates` → frontend polling `GET /api/jobs/{id}/uploads`).
7. **Điều chỉnh trọng số chấm điểm (Embedding / LLM) và tái xếp hạng hàng loạt** (`PATCH /api/jobs/{id}/weights` → `UNNEST` Batch UPDATE).
8. **Sàng lọc nhanh tự động (`auto-triage`) và gửi email thông báo bán tự động có kiểm duyệt cảnh báo** (`POST /api/jobs/{id}/candidates/auto-triage` + `ThreadPoolExecutor` + chống gửi trùng `last_notified_status`).
9. **Cập nhật trạng thái tuyển dụng / ghi chú HR / gửi email đơn lẻ** (`PATCH /api/candidates/{id}`).
10. **Sinh bộ câu hỏi phỏng vấn cá nhân hóa** (`POST /api/candidates/{id}/interview-guide`).
11. **Xuất bảng xếp hạng CSV chuẩn Excel tiếng Việt** (`GET /api/jobs/{id}/candidates/export`).
12. **Quản trị người dùng, duyệt quyền nhà tuyển dụng và xem Audit Log** (`/api/users`, `/api/audit-logs`, `/api/auth/request-recruiter`).

---

## 6. Tài liệu sẵn có trong repo
- `docs/cv-jd-matching/srs/cv-jd-matching-flows.md` và các sơ đồ swimlane PlantUML (`.puml`, `.svg`, `.png`).
- `README.md` và `ANALYSIS.md` ở thư mục gốc.
- `CHANGES_SUMMARY.md` ghi lịch sử thay đổi dự án.
- `backend/eval/scores.json` chứa điểm đánh giá live của 30 cặp CV–JD.
