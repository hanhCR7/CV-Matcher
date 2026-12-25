# CV-JD Matcher 🚀

Hệ thống hỗ trợ nhà tuyển dụng tự động phân tích CV, trích xuất dữ liệu có cấu trúc và đánh giá mức độ tương thích giữa Hồ sơ ứng viên (CV) và Bản mô tả công việc (Job Description - JD). 

Dự án sử dụng cơ chế **Chấm điểm Hybrid (Lai)** kết hợp giữa **Local Semantic Embeddings** (so khớp ngữ nghĩa nhanh, không tốn phí) và **OpenAI LLM** (đánh giá sâu về năng lực, kinh nghiệm thực tế và red flags). Hệ thống hỗ trợ hoàn hảo cả **tiếng Việt** và **tiếng Anh**.

---

## ✨ Các Tính Năng Nổi Bật

- 📂 **Hỗ trợ đa định dạng**: Trích xuất nội dung văn bản từ các file CV/JD dạng `.pdf`, `.docx`, `.txt`, `.md` (bao gồm cả việc đọc bảng biểu trong file Word). File ảnh (`.png`, `.jpg`, `.jpeg`, `.webp`) và **PDF scan không có lớp text** (tự render từng trang ra PNG ngay trong RAM bằng `pypdfium2`) được đọc tự động bằng OCR qua OpenAI Vision.
- 🧠 **Trích xuất dữ liệu có cấu trúc (Structured Extraction)**: Sử dụng OpenAI định dạng cấu trúc JSON chuẩn cho thông tin CV (Họ tên, Liên hệ, Kỹ năng, Học vấn, Kinh nghiệm làm việc chi tiết) và JD (Yêu cầu kỹ năng, Học vấn, Kinh nghiệm, Trách nhiệm).
- 🎯 **Chấm điểm kết hợp Hybrid Matcher (Tùy chỉnh trọng số theo vị trí)**:
  - **Embedding Score (mặc định 40% trọng số)**: Sử dụng mô hình Vector Embedding đa ngôn ngữ chạy cục bộ (local) để tính độ tương đồng ngữ nghĩa của kỹ năng và profile tổng thể (ví dụ: nhận biết được `"ReactJS"` tương tự `"React"` hoặc `"Vue.js"` tương tự `"Vue"`).
  - **LLM Score (mặc định 60% trọng số)**: Sử dụng OpenAI để phân tích sâu kinh nghiệm, mức độ liên quan của dự án, độ phù hợp về cấp bậc (Seniority) và phát hiện các điểm nghi vấn (career gap, nhảy việc quá nhanh).
  - **Công thức tính điểm linh hoạt**: $\text{Final Score} = w \times \text{Embedding Score} + (1 - w) \times \text{LLM Score}$ (mặc định $w = 0.4$; Nhà tuyển dụng có thể kéo thanh gạt tùy chỉnh riêng cho từng vị trí và xếp hạng lại tức thì không tốn thêm token).
- 🌗 **Giao diện Web Next.js**: Hỗ trợ chế độ Sáng/Tối, phân quyền 3 vai trò — Quản trị viên (`admin`), Nhà tuyển dụng (`recruiter`) và Ứng viên (`viewer`), đăng nhập 2 bước (2FA OTP) hoặc Google, tìm kiếm, lọc và xếp hạng ứng viên theo mức độ phù hợp.
- ⏳ **Upload CV bất đồng bộ (hàng đợi PostgreSQL)**: `POST /api/jobs/{id}/candidates` chỉ lưu file vào bảng `upload_jobs` rồi trả **HTTP 202** ngay; worker nền xử lý song song (`FOR UPDATE SKIP LOCKED`), tự thử lại lỗi tạm thời, tự khôi phục việc bị treo sau khi restart và giao diện hiển thị tiến độ theo thời gian thực.
- 🛡️ **Chống Prompt Injection & cảnh báo lệch điểm**: CV/JD được coi là dữ liệu không tin cậy (bọc thẻ, loại ký tự ẩn, phát hiện câu lệnh tấn công). Hệ thống gắn cảnh báo cho HR khi nghi ngờ thao túng hoặc khi điểm Embedding và LLM chênh nhau bất thường (mặc định ≥ 35 điểm).
- 📏 **Bộ đánh giá có nhãn**: 30 cặp CV–JD (`backend/eval/run_eval.py`) để kiểm chứng ngưỡng/trọng số (`make eval`) và 50 mẫu song ngữ kiểm chuẩn định lượng bộ lọc Prompt Injection (`backend/eval/eval_safety.py`).
- ⚡ **Mở rộng v2 (tùy chọn qua biến môi trường)**:
  - **Redis Rate Limiting** (`REDIS_URL`): đồng bộ giới hạn tốc độ giữa nhiều worker/replica (tự fallback RAM).
  - **Object Storage S3/MinIO** (`S3_ENDPOINT_URL`, `S3_PUBLIC_ENDPOINT_URL`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`): lưu & tải lại CV gốc qua presigned URL; bật MinIO cục bộ bằng `docker compose --profile storage up -d --build`.
  - **Talent Pool chéo JD** (`GET /api/jobs/{id}/talent-pool`): gợi ý ứng viên tương đồng từ các vị trí khác bằng embedding + kỹ năng.
  - **Tuân thủ BVDLCN & chi phí AI**: cờ `PII_MASKING_ENABLED`, `REQUIRE_UPLOAD_CONSENT` (Luật BVDLCN 91/2025/QH15), cấu hình `OCR_DETAIL` (`high`/`low`/`auto`), SSE tiến độ upload (`/uploads/stream`) và log JSON kèm `X-Request-ID`.
- ⚡ **API RESTful mạnh mẽ**: Được xây dựng trên FastAPI, tự động sinh tài liệu tích hợp Swagger UI.
- 🛡️ **Hoạt động Ngoại tuyến Linh hoạt (Offline Fallback)**: Tự động phát hiện và chuyển sang chế độ đối chiếu từ khóa chính xác khi máy chủ không có kết nối internet hoặc không đủ RAM để tải mô hình Embedding local.

---

## 🛠️ Công Nghệ Sử Dụng

### Backend
- **Python 3.12 / 3.13**
- **FastAPI**: Khung ứng dụng web API hiệu năng cao, hỗ trợ Asynchronous (async/await).
- **OpenAI Python SDK (`openai`)**: Kết nối với các mô hình OpenAI qua `OPENAI_API_KEY` và `OPENAI_MODEL` (ví dụ `gpt-4o-mini`).
- **Sentence-Transformers**: Tạo vector biểu diễn văn bản cục bộ bằng mô hình `paraphrase-multilingual-MiniLM-L12-v2`.
- **pdfplumber & python-docx**: Thư viện xử lý và bóc tách nội dung tệp tin văn bản.
- **PostgreSQL 16 (`psycopg` v3 + Connection Pool + Alembic)**: Lưu trữ dữ liệu chuẩn `JSONB` / `TIMESTAMPTZ`, hỗ trợ ghi đồng thời cao (`SELECT ... FOR UPDATE`), Batch SQL khử N+1 query và quản lý phiên bản schema qua Alembic.
- **Docker & Docker Compose**: Đóng gói trọn bộ cụm `db` (Postgres), `backend` (FastAPI) và `frontend` (Next.js), hỗ trợ cả chạy lẻ container DB khi phát triển cục bộ lẫn chạy Full Stack container.

### Frontend
- **Next.js (App Router) & React 19 + TypeScript**
- **Tailwind CSS v4**: Giao diện Responsive hỗ trợ Light/Dark mode thông qua biến CSS và thuộc tính `data-theme`.
- **Proxy `/api/*`**: Next.js tự chuyển tiếp mọi yêu cầu `/api/*` sang Backend FastAPI (biến `BACKEND_URL`, mặc định `http://127.0.0.1:8000`) nên trình duyệt giao tiếp cùng origin, không gặp lỗi CORS.

---

## 📁 Cấu Trúc Thư Mục

```text
cv-jd-matcher/
├── Makefile                 # Bảng lệnh điều khiển nhanh (make dev, make test, make migrate, make docker-up...)
├── LICENSE                  # Giấy phép MIT
├── docker-compose.yml       # Khởi chạy cụm PostgreSQL 16 + FastAPI Backend + Next.js Frontend
├── docker/postgres/         # Script SQL tự tạo thêm DB kiểm thử `cv_matcher_test` khi khởi tạo container
├── docs/                    # Tài liệu phân tích nghiệp vụ & SRS (Use Case, Swimlane, Flows)
├── backups/legacy-sqlite/   # Bản sao lưu SQLite cũ, dùng cho `make import-sqlite`
├── backend/
│   ├── app/
│   │   ├── api/             # Routes (Auth, Jobs, Candidates, Admin & Audit)
│   │   │   ├── auth_routes.py      # API đăng nhập, đăng ký, OTP 2FA, quên mật khẩu, Google OAuth
│   │   │   ├── admin_routes.py     # API quản lý người dùng & nhật ký hệ thống dành cho admin
│   │   │   ├── job_routes.py       # API tạo/xem/xóa vị trí tuyển dụng và cập nhật trọng số chấm điểm
│   │   │   └── candidate_routes.py # API nộp CV (hàng đợi 202), trạng thái upload, lọc/xếp hạng, auto-triage, phỏng vấn AI, xuất CSV
│   │   ├── auth/            # JWT token handler, băm mật khẩu, OTP 2FA & quản lý User
│   │   │   ├── security.py         # Băm mật khẩu scrypt, JWT, cookie/CSRF, giới hạn đăng nhập
│   │   │   ├── otp_store.py        # Mã OTP 2FA trên PostgreSQL (UPSERT + khóa dòng FOR UPDATE)
│   │   │   └── user_store.py       # Quản lý tài khoản người dùng (khóa FOR UPDATE bảo vệ LastAdmin)
│   │   ├── candidate/       # Xử lý nghiệp vụ ứng viên (Đề phỏng vấn AI & Xuất báo cáo)
│   │   │   ├── interview.py        # Sinh bộ câu hỏi phỏng vấn cá nhân hóa bằng AI
│   │   │   └── exporter.py         # Xuất bảng xếp hạng ứng viên ra CSV chuẩn UTF-8 BOM cho Excel
│   │   ├── core/            # Cấu hình DB Pool, RBAC Permissions, Audit Logging, Mailer, Schemas
│   │   │   ├── db.py               # Quản lý PostgreSQL Connection Pool đồng bộ (psycopg v3)
│   │   │   ├── permissions.py      # Xác thực JWT và kiểm tra phân quyền theo vai trò / chủ sở hữu
│   │   │   ├── audit.py            # Nhật ký hoạt động quản trị trên PostgreSQL
│   │   │   ├── mailer.py           # Gửi email qua Resend HTTPS API / SMTP
│   │   │   └── models.py           # Định nghĩa các Schema dữ liệu Pydantic toàn hệ thống
│   │   ├── document/        # Đọc tệp CV/JD, OCR ảnh & Trích xuất cấu trúc JSON
│   │   │   ├── parser.py           # Trích xuất text từ tệp PDF/DOCX/TXT/MD
│   │   │   ├── ocr.py              # OCR bằng OpenAI Vision cho file ảnh & PDF scan (pypdfium2 in-memory PNG)
│   │   │   └── extractor.py        # Gọi OpenAI API bóc tách văn bản sang JSON có cấu trúc
│   │   ├── job/             # Quản lý Vị trí tuyển dụng (JD) & Lưu trữ Pipeline ứng viên
│   │   │   ├── storage.py          # Truy vấn PostgreSQL JSONB & Batch Update không N+1
│   │   │   └── queue.py            # Hàng đợi upload CV bất đồng bộ (bảng upload_jobs, worker nền, retry, khôi phục)
│   │   ├── matching/        # Vector Embeddings & Thuật toán đối chiếu chấm điểm Hybrid
│   │   │   ├── embeddings.py       # Xử lý vector embedding cục bộ để so khớp ngữ nghĩa kỹ năng
│   │   │   ├── matcher.py          # Thuật toán lai (Hybrid) tính điểm tương thích
│   │   │   └── safety.py           # Chống prompt injection & cảnh báo lệch điểm Embedding/LLM
│   │   └── main.py          # Entry point FastAPI (lifespan Connection Pool, CORS & gắn routers)
│   ├── docker/              # Đóng gói container Backend cho các môi trường
│   │   ├── Dockerfile              # Đóng gói FastAPI (PyTorch CPU + tự chạy Alembic upgrade)
│   │   └── entrypoint.sh           # Script chạy migration trước khi bật Uvicorn
│   ├── eval/                # Tập 30 cặp CV–JD có nhãn + script hiệu chỉnh ngưỡng/trọng số (dataset.json, run_eval.py)
│   ├── migrations/          # Lịch sử phiên bản schema PostgreSQL (Alembic: 0001 schema gốc, 0002 upload_jobs)
│   ├── scripts/
│   │   └── migrate_sqlite_to_postgres.py # Công cụ chuyển dữ liệu từ file SQLite cũ sang Postgres
│   ├── tests/               # Bộ test pytest (giả lập LLM và model embedding, không cần mạng)
│   ├── alembic.ini          # Cấu hình Alembic quản lý phiên bản schema PostgreSQL
│   ├── requirements.txt     # Danh sách thư viện Python cần cài đặt
│   ├── requirements-dev.txt # Thư viện chạy test (kèm requirements.txt + pytest)
│   ├── .env.example         # File mẫu cấu hình biến môi trường
│   └── .env                 # File cấu hình thật và API Key (tạo từ .env.example, không commit)
└── frontend/                # Ứng dụng web Next.js (App Router + Tailwind CSS)
    ├── Dockerfile           # Đóng gói Next.js standalone chạy dưới quyền non-root
    ├── next.config.ts       # Cấu hình output standalone & rewrite /api/* -> BACKEND_URL
    └── src/
        ├── app/             # Các trang: /login, /jobs, /jobs/new, /jobs/[id], /account, /admin/*
        ├── components/      # UI dùng chung + auth/ (luồng đăng nhập) + jobs/ (thẻ CV, phễu, bảng lọc)
        └── lib/             # API client, kiểu dữ liệu, AuthProvider và phân quyền giao diện
```

---

## 🚀 Hướng Dẫn Cài Đặt & Chạy Ứng Dụng

Dự án hỗ trợ **2 chế độ vận hành** và đi kèm [`Makefile`](./Makefile) giúp thao tác nhanh chỉ với 1 lệnh (`make help` để xem toàn bộ danh sách):
- **Cách A — Full Docker Compose** (`make docker-up`): chạy trọn bộ Postgres + Backend + Frontend trong container.
- **Cách B — Hybrid Dev** (`make install && make dev`): chỉ bật PostgreSQL bằng Docker ở cổng `5433`, còn FastAPI & Next.js chạy trực tiếp trên máy để hot-reload nhanh.

### Cách A: Chạy trọn bộ bằng Docker Compose
1. Tạo file `backend/.env` từ `backend/.env.example` và điền `OPENAI_API_KEY`:
   ```bash
   cp backend/.env.example backend/.env
   ```
2. Khởi chạy cả 3 container (`db`, `backend`, `frontend`):
   ```bash
   docker compose up -d --build
   ```
   *(Container `backend` tự động chạy `alembic upgrade head` để khởi tạo bảng và lưu cache mô hình embedding vào volume `hf_cache`).*
3. Truy cập giao diện tại **http://localhost:3000** (Backend: `http://localhost:8000`, Swagger: `http://localhost:8000/docs`). Dùng `make docker-logs` để xem log, `make docker-down` để dừng.

---

### Cách B: Chế độ Phát triển (Postgres trong Docker + Code trên máy thật)

#### 1. Khởi chạy PostgreSQL bằng Docker
Ở thư mục gốc dự án:
```bash
docker compose up -d db
```
*(Mặc định container mở cổng `localhost:5433` để không xung đột nếu máy đã cài sẵn PostgreSQL ở cổng `5432`, đồng thời tạo sẵn cả 2 DB `cv_matcher` và `cv_matcher_test`).*

#### 2. Chuẩn bị Môi trường Backend
Di chuyển vào thư mục `backend` và khởi tạo môi trường ảo Python:

```bash
cd backend

# Khuyến nghị sử dụng Python 3.12 hoặc 3.13 để tránh các lỗi biên dịch thư viện trên Python 3.14+
python3 -m venv venv
source venv/bin/activate  # Trên Windows: venv\Scripts\activate

# Cài đặt các thư viện phụ thuộc
pip install -r requirements.txt
```

#### 3. Cấu hình Biến Môi trường (`.env`) & Chạy Migration
Tạo tệp `.env` từ tệp mẫu `.env.example` trong thư mục `backend`:

```bash
cp .env.example .env
```

Nhập các khóa cấu hình sau vào `.env`:
```ini
# Bắt buộc: API Key và tên model OpenAI
OPENAI_API_KEY=YOUR_OPENAI_API_KEY_HERE
OPENAI_MODEL=gpt-4o-mini

# Chuỗi kết nối PostgreSQL (mặc định cổng 5433 khớp với container `db`; đổi thành 5432 nếu dùng Postgres cài trực tiếp trên máy)
DATABASE_URL=postgresql://cvmatcher:cvmatcher@localhost:5433/cv_matcher

# Tùy chọn: Kích thước Connection Pool PostgreSQL (mặc định 2 / 10)
# DB_POOL_MIN_SIZE=2
# DB_POOL_MAX_SIZE=10

# Tùy chọn: Bật/tắt OCR cho file ảnh & PDF scan (Mặc định: true; tối đa 10 trang/PDF scan)
ENABLE_OCR=true
# OCR_MAX_PDF_PAGES=10

# Tùy chọn: Thời hạn token đăng nhập (phút, mặc định 480) và email admin đầu tiên
# ACCESS_TOKEN_MINUTES=480
# ADMIN_EMAIL=admin@example.com

# Tùy chọn: Chỉ gửi cookie qua HTTPS (bật true khi production, để false khi chạy http://localhost)
# COOKIE_SECURE=true

# Tùy chọn: Gửi email xác minh / quên mật khẩu / OTP 2FA (qua Resend HTTPS API hoặc SMTP).
# Khi đặt RESEND_API_KEY hoặc SMTP_HOST, hệ thống tự bật xác minh email và OTP khi đăng nhập.
# APP_BASE_URL=http://localhost:3000
# RESEND_API_KEY=re_xxxxxxxxx
# SMTP_HOST=smtp.gmail.com
# SMTP_PORT=587
# SMTP_TLS=true
# SMTP_USER=your-email@gmail.com
# SMTP_PASSWORD=your-app-password
# SMTP_FROM=CV Matcher <your-email@gmail.com>
# REQUIRE_EMAIL_VERIFICATION=auto
# REQUIRE_LOGIN_OTP=auto

# Tùy chọn: Khóa bí mật ký JWT (nên đặt chuỗi ngẫu nhiên dài khi chạy production)
# JWT_SECRET=change_me_to_a_long_random_secret

# Tùy chọn: Cho phép tự đăng ký tài khoản viewer (Mặc định: true)
ALLOW_REGISTRATION=true

# Tùy chọn: Origin được gọi trực tiếp Backend (không dùng `*`). Mặc định chỉ cho http://localhost:3000 và
# http://127.0.0.1:3000; Next.js gọi qua proxy /api nên production có thể để trống (CORS_ORIGINS=)
# CORS_ORIGINS=https://ten-mien-cua-ban

# Tùy chọn: Client ID từ Google Cloud Console để bật nút Đăng nhập bằng Google
# GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com

# Tùy chọn: Hàng đợi upload CV bất đồng bộ
# UPLOAD_MODE=async           # async (mặc định, API trả 202) | inline (xử lý ngay trong request, dùng khi debug/test)
# UPLOAD_WORKERS=2            # số luồng worker nền mỗi tiến trình backend (0 = tắt)
# UPLOAD_MAX_ATTEMPTS=2       # số lần thử tối đa với lỗi tạm thời (mạng/OpenAI)
# UPLOAD_MAX_BYTES=15728640   # dung lượng tối đa mỗi file CV (15MB)
# UPLOAD_STALE_SECONDS=600    # việc "processing" quá thời gian này bị coi là treo và đưa lại hàng đợi
# UPLOAD_RETENTION_DAYS=7     # số ngày giữ lịch sử upload đã xong/thất bại

# Tùy chọn: Ngưỡng cảnh báo khi điểm Embedding và LLM chênh nhau (mặc định 35 điểm)
# SCORE_DIVERGENCE_THRESHOLD=35
```

Chạy Alembic để tạo schema PostgreSQL (và di chuyển dữ liệu từ bản sao lưu SQLite cũ nếu cần):
```bash
alembic upgrade head

# (Tùy chọn) Chuyển toàn bộ dữ liệu từ SQLite cũ sang PostgreSQL:
python scripts/migrate_sqlite_to_postgres.py --sqlite ../backups/legacy-sqlite/cv_matcher.db
```

#### 4. Khởi chạy Server Backend (cổng localhost:8000)
```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

> **Lưu ý trong lần chạy đầu tiên**: Hệ thống sẽ tự động tải mô hình Vector Embedding đa ngôn ngữ `paraphrase-multilingual-MiniLM-L12-v2` (~470MB) từ HuggingFace về máy chủ. Quá trình này cần kết nối Internet và mất từ 1-3 phút tùy thuộc vào tốc độ mạng. Ở các lần chạy tiếp theo, mô hình sẽ được đọc trực tiếp từ bộ nhớ đệm (cache) cục bộ.

#### 5. Khởi chạy Frontend Next.js (cổng 3000)
Mở một terminal mới và chạy:

```bash
cd frontend
npm install
npm run dev
```

Nếu Backend không chạy ở `http://127.0.0.1:8000`, đặt biến môi trường `BACKEND_URL` trước khi chạy Next.js:

```bash
BACKEND_URL=http://127.0.0.1:8000 npm run dev
```

#### 6. Truy cập Ứng dụng & Tài khoản Quản trị đầu tiên
- Giao diện Web: **[http://localhost:3000](http://localhost:3000)**
  - Lần đầu mở khi chưa có tài khoản nào, hệ thống tự chuyển tới màn hình **Thiết lập quản trị viên** để tạo tài khoản `admin` đầu tiên.
  - Tài khoản tự đăng ký sau đó mặc định có vai trò **Ứng viên** (`viewer`: xem vị trí, nộp CV ứng tuyển, tự xem AI đánh giá độ khớp trên hồ sơ của mình và rút hồ sơ nếu muốn) và có thể gửi yêu cầu nâng lên **Nhà tuyển dụng** (`recruiter`) để đăng tuyển và sàng lọc hàng loạt.
- Tài liệu API tương tác (Swagger UI): **[http://localhost:8000/docs](http://localhost:8000/docs)**

---

## 🌐 Triển Khai Production

1. **Backend (FastAPI)**:
   ```bash
   cd backend
   source venv/bin/activate
   # Đảm bảo đã đặt JWT_SECRET (chuỗi ngẫu nhiên dài, ví dụ `python -c "import secrets; print(secrets.token_urlsafe(48))"`),
   # OPENAI_API_KEY, OPENAI_MODEL, DATABASE_URL (trỏ tới PostgreSQL production) và COOKIE_SECURE=true trong backend/.env.
   # Nếu thiếu JWT_SECRET, mỗi lần restart mọi người sẽ bị đăng xuất.
   alembic upgrade head   # cập nhật schema PostgreSQL trước khi khởi động
   uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 2 --proxy-headers --forwarded-allow-ips=127.0.0.1
   ```
   > Mỗi tiến trình uvicorn chạy `UPLOAD_WORKERS` luồng xử lý CV nền (ví dụ `--workers 2` × `UPLOAD_WORKERS=2` = 4 CV song song). Điều chỉnh theo hạn mức rate-limit OpenAI và tài nguyên máy.
2. **Frontend (Next.js Standalone)**:
   ```bash
   cd frontend
   npm ci
   BACKEND_URL=http://127.0.0.1:8000 npm run build
   cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/
   PORT=3000 HOSTNAME=127.0.0.1 node .next/standalone/server.js
   ```
   *(Hoặc chạy trực tiếp bằng container qua `frontend/Dockerfile` đã đóng gói sẵn bản standalone non-root).*
3. **Reverse Proxy & Google OAuth**:
   - Đặt Nginx hoặc Caddy phía trước trỏ domain HTTPS về `127.0.0.1:3000` (Next.js tự proxy `/api/*` sang Backend; hoặc cấu hình proxy `/api/*` trực tiếp sang `127.0.0.1:8000` để giảm một bước trung gian).
   - Nếu dùng đăng nhập Google, hãy thêm đúng origin (`http://localhost:3000` khi phát triển hoặc `https://ten-mien-cua-ban` khi production) vào mục **Authorized JavaScript origins** trong Google Cloud Console.
   - `--forwarded-allow-ips` phải là IP của reverse proxy. Nếu thiếu, giới hạn đăng nhập/đăng ký theo IP sẽ thấy IP của proxy thay vì IP người dùng (mọi người dùng chung một giới hạn). Nếu Nginx/Caddy chạy cùng máy, dùng `127.0.0.1`; nếu tách máy, dùng IP của máy proxy.

### Bảo mật phiên đăng nhập
- **Thu hồi token khi đổi mật khẩu**: mỗi tài khoản có `token_version`; đổi mật khẩu (tự đổi hoặc admin đặt lại) sẽ tăng số này nên mọi token đã cấp trước đó hết hiệu lực ngay. Token cấp trước khi có tính năng này vẫn dùng được cho đến khi đổi mật khẩu lần đầu.
- **CORS**: mặc định chỉ mở cho `http://localhost:3000` và `http://127.0.0.1:3000`, cấu hình qua `CORS_ORIGINS` (không chấp nhận `*`).
- **Cookie `HttpOnly` + chống CSRF**: phiên đăng nhập nằm trong cookie `cvm_session` (`HttpOnly`, `SameSite=Lax`) nên JavaScript, kể cả mã độc khi có lỗi XSS, không đọc được token; frontend không còn lưu token ở `localStorage`. Request ghi dữ liệu (POST/PATCH/DELETE) dùng cookie phải gửi thêm header `X-CSRF-Token` trùng với cookie `cvm_csrf` (double-submit), nên trang web khác không thể lạm dụng cookie của bạn. Client API vẫn có thể dùng header `Authorization: Bearer <token>` (không cần CSRF). `POST /api/auth/logout` xóa cookie.
- **Khi chạy production qua HTTPS**: đặt `COOKIE_SECURE=true` trong `backend/.env` để cookie chỉ đi qua HTTPS. Đừng bật khi chạy `http://localhost` vì trình duyệt sẽ không gửi cookie và bạn sẽ không đăng nhập được.
- **Đổi tên miền / chia origin**: cookie là cookie cùng origin với giao diện, nên phải truy cập API qua proxy `/api` của Next.js (hoặc reverse proxy cùng tên miền), không gọi trực tiếp backend từ một origin khác.
- **Xác minh email & Quên mật khẩu (SMTP)**: khi cấu hình `SMTP_HOST` (hoặc đặt `REQUIRE_EMAIL_VERIFICATION=true`), người dùng tự đăng ký phải bấm liên kết xác minh trong email trước khi đăng nhập. Link đặt lại mật khẩu gắn với `token_version` hiện tại nên **chỉ dùng được một lần duy nhất** và đồng thời thu hồi mọi phiên đăng nhập cũ. Khi tài khoản đã xác minh email, đăng nhập Google cùng email sẽ **tự động liên kết** an toàn (nếu chưa xác minh email thì vẫn chặn để tránh chiếm tài khoản).
- **Xác thực 2 bước (2FA OTP qua Email)**: khi đã cấu hình `SMTP_HOST` (hoặc đặt `REQUIRE_LOGIN_OTP=true`), đăng nhập bằng Email + Mật khẩu sẽ yêu cầu bước thứ 2 là nhập mã OTP 6 chữ số gửi về email (hiệu lực 10 phút, dùng 1 lần). Mã OTP được băm HMAC-SHA256 trước khi lưu vào PostgreSQL và tự hủy ngay sau 5 lần nhập sai liên tiếp. (Đăng ký lần đầu qua link xác minh email và đăng nhập bằng Google vào thẳng ứng dụng).
- **Chống Prompt Injection**: nội dung CV/JD (kể cả chữ ẩn, OCR, ký tự zero-width) luôn bị coi là *dữ liệu*, không phải chỉ dẫn. `app/matching/safety.py` (1) bọc tài liệu trong thẻ `<untrusted_document>` và vô hiệu hóa thẻ đóng giả mạo, (2) loại ký tự ẩn/điều khiển và giới hạn độ dài, (3) thêm chỉ dẫn hệ thống yêu cầu LLM bỏ qua mọi mệnh lệnh nằm trong tài liệu, (4) quét heuristic cả văn bản gốc lẫn dữ liệu đã trích xuất để phát hiện câu như "bỏ qua mọi chỉ dẫn / chấm 100 điểm / reveal system prompt". Khi phát hiện, hồ sơ **vẫn được chấm** nhưng gắn cảnh báo `⚠ Cần kiểm tra` cho HR. Đây là lớp giảm thiểu, không phải bảo đảm tuyệt đối — HR vẫn nên xem lại các hồ sơ có cảnh báo.
- **Cảnh báo lệch điểm Embedding ↔ LLM**: khi `|Embedding − LLM| ≥ SCORE_DIVERGENCE_THRESHOLD` (mặc định 35 điểm, chỉ khi có model embedding thật) hồ sơ được gắn cảnh báo vì có thể LLM bị thao túng hoặc việc trích xuất sai.
- **Nhật ký hoạt động (Audit Log)**: mọi thao tác quản trị và phân quyền (thiết lập admin, tạo user, xin/duyệt/từ chối quyền nhà tuyển dụng, đổi vai trò, khóa/mở khóa, đặt lại mật khẩu, xóa vị trí…) đều được lưu vào bảng `audit_logs` và xem được tại `/admin/audit`.

---

## 🧪 Chạy Test

Bộ test dùng dữ liệu giả lập cho OpenAI và model embedding (không cần API key hay Internet), và chạy trên database kiểm thử riêng `cv_matcher_test` để không ảnh hưởng dữ liệu thật:

```bash
make test
# Hoặc chạy thủ công:
docker compose up -d db
cd backend
pip install -r requirements-dev.txt
pytest
```

Nếu phát hiện một lỗi mà chưa kịp sửa, bạn có thể viết trước test tái hiện lỗi đó và đánh dấu `@pytest.mark.xfail(strict=True)`; khi sửa xong, pytest sẽ nhắc bỏ dấu `xfail`.

### Đánh giá chất lượng chấm điểm (ngưỡng & trọng số)

`backend/eval/dataset.json` gồm **30 cặp CV–JD có nhãn** (`fit` / `maybe` / `nofit`, 6 JD × 12 CV tổng hợp, không chứa dữ liệu cá nhân thật) dùng để kiểm chứng trọng số Embedding/LLM, ngưỡng 75/50 và ngưỡng khớp kỹ năng cosine (`SKILL_MATCH_THRESHOLD = 0.62`):

```bash
make eval                        # offline, không tốn token: đo tín hiệu khớp kỹ năng chính xác
make eval ARGS="--mock-llm"      # offline với LLM giả lập: kiểm tra bảng quét trọng số w = 0..100% & phân bố 90/75/50
make eval-live                   # gọi embedding + OpenAI thật, lưu điểm vào backend/eval/scores.json
# Phân tích lại điểm đã lưu (quét w = 0..100%, ngưỡng fit/maybe tối ưu, ngưỡng cosine):
cd backend && ./venv/bin/python -m eval.run_eval --scores eval/scores.json
```

Báo cáo gồm Spearman, AUC (fit vs nofit, maybe vs nofit), accuracy theo ngưỡng và ngưỡng tối ưu cho từng trọng số. Hãy chạy `make eval-live` trước khi đổi `DEFAULT_EMBEDDING_WEIGHT`, các ngưỡng trong `matcher.py` hoặc ngưỡng cosine; 30 cặp là mẫu nhỏ nên coi kết quả là chỉ báo định hướng, và nên bổ sung CV thực đã ẩn danh khi có.

---

## 🛰️ Chi Tiết API Endpoints

| Method | Endpoint | Mô tả |
| :--- | :--- | :--- |
| **GET** | `/api/auth/config` | Lấy cấu hình đăng nhập (`setup_required`, `registration_enabled`, `google_client_id`) |
| **POST** | `/api/auth/setup` | Tạo tài khoản `admin` đầu tiên (chỉ dùng khi hệ thống chưa có user nào) |
| **POST** | `/api/auth/login` | Bước 1 đăng nhập bằng email & mật khẩu (trả `otp_token` nếu bật 2FA SMTP) |
| **POST** | `/api/auth/otp/verify` | Bước 2 đăng nhập 2FA: xác thực `otp_token` + mã OTP 6 chữ số để cấp phiên |
| **POST** | `/api/auth/otp/resend` | Gửi lại mã OTP 2FA cho phiên `otp_token` hiện tại |
| **POST** | `/api/auth/register` | Tự đăng ký tài khoản `viewer` mới (nếu bật SMTP sẽ gửi email xác minh) |
| **POST** | `/api/auth/verify-email` | Xác minh email từ liên kết trong hộp thư và đăng nhập |
| **POST** | `/api/auth/resend-verification` | Gửi lại email xác minh tài khoản |
| **POST** | `/api/auth/forgot-password` | Yêu cầu gửi liên kết đặt lại mật khẩu qua email |
| **POST** | `/api/auth/reset-password` | Đặt lại mật khẩu mới từ liên kết một lần trong email |
| **POST** | `/api/auth/google` | Đăng nhập / đăng ký bằng Google ID token (tự gắn nếu tài khoản cùng email đã xác minh) |
| **POST** | `/api/auth/google/link` | Gắn tài khoản Google vào tài khoản đang đăng nhập |
| **GET** | `/api/auth/me` | Lấy thông tin tài khoản hiện tại |
| **POST** | `/api/auth/logout` | Xóa cookie phiên đăng nhập (không cần đăng nhập để gọi) |
| **POST** | `/api/auth/change-password` | Đổi mật khẩu của chính tài khoản đang đăng nhập |
| **POST** | `/api/auth/request-recruiter` | Tài khoản `viewer` gửi yêu cầu nâng quyền lên `recruiter` |
| **GET** | `/api/users` | *(Admin)* Lấy danh sách toàn bộ người dùng |
| **POST** | `/api/users` | *(Admin)* Tạo tài khoản người dùng mới |
| **PATCH** | `/api/users/{user_id}` | *(Admin)* Cập nhật vai trò, trạng thái khóa/mở, đặt lại mật khẩu, xác minh email, duyệt yêu cầu recruiter |
| **GET** | `/api/audit-logs` | *(Admin)* Xem nhật ký hoạt động quản trị và phân quyền |
| **POST** | `/api/jobs` | *(Admin / Recruiter)* Tạo mới Job từ nội dung JD văn bản dán trực tiếp (`{"raw_text": "..."}`) |
| **POST** | `/api/jobs/upload` | *(Admin / Recruiter)* Tạo mới Job bằng cách upload file JD (`.pdf`, `.docx`, `.txt`, `.md` hoặc ảnh `.png`, `.jpg`, `.jpeg`, `.webp` qua OCR; tối đa 15MB) |
| **GET** | `/api/jobs` | *(Đã đăng nhập)* Lấy danh sách toàn bộ các vị trí tuyển dụng (Jobs) |
| **GET** | `/api/jobs/{job_id}` | *(Đã đăng nhập)* Lấy thông tin chi tiết của một vị trí tuyển dụng |
| **PATCH** | `/api/jobs/{job_id}/weights` | *(Admin / Chủ job)* Cập nhật tỷ lệ trọng số chấm điểm (`embedding_weight` 0–100%) và tính lại điểm ứng viên |
| **DELETE** | `/api/jobs/{job_id}` | *(Admin / Chủ job)* Xóa vị trí tuyển dụng và toàn bộ hồ sơ ứng viên đi kèm |
| **POST** | `/api/jobs/{job_id}/candidates` | *(Đã đăng nhập)* Đưa danh sách CV vào hàng đợi xử lý nền, trả **202** + `uploads[]` (`id`, `status`: `queued/processing/done/failed`); lưu `owner_id` là người tải lên. `UPLOAD_MODE=inline` xử lý ngay và trả `candidates`/`errors` (200) |
| **GET** | `/api/jobs/{job_id}/uploads` | *(Đã đăng nhập)* Trạng thái xử lý các CV đã nộp (admin/chủ job thấy tất cả, người khác chỉ thấy file của mình) — dùng để polling |
| **GET** | `/api/uploads/{upload_id}` | *(Chủ file / chủ job / Admin)* Trạng thái một file trong hàng đợi (`attempts`, `error`, `candidate_id`) |
| **GET** | `/api/jobs/{job_id}/candidates` | *(Đã đăng nhập)* Xem danh sách ứng viên (admin/chủ job thấy tất cả; tài khoản khác chỉ thấy CV của mình) |
| **GET** | `/api/candidates/by-job` | *(Admin / Recruiter)* Lấy ứng viên gom theo `job_id` của các vị trí được quyền quản lý bằng 1 truy vấn SQL cho Dashboard |
| **POST** | `/api/jobs/{job_id}/candidates/auto-triage` | *(Admin / Chủ job)* Sàng lọc nhanh hàng loạt hồ sơ `Mới nộp` theo ngưỡng điểm AI (Shortlist / Từ chối) |
| **GET** | `/api/jobs/{job_id}/candidates/export` | *(Admin / Chủ job)* Xuất bảng xếp hạng ứng viên ra file CSV (UTF-8 BOM chuẩn tiếng Việt cho Excel) |
| **PATCH** | `/api/candidates/{candidate_id}` | *(Admin / Chủ job)* Cập nhật trạng thái quy trình, ghi chú nội bộ HR và gửi email thông báo |
| **POST** | `/api/candidates/{candidate_id}/interview-guide` | *(Admin / Chủ job)* Sinh (hoặc tạo lại) bộ câu hỏi phỏng vấn cá nhân hóa bằng AI và lưu vào DB |
| **DELETE** | `/api/candidates/{candidate_id}` | *(Admin / Chủ job / Người tải CV)* Xóa hồ sơ của một ứng viên cụ thể |
| **GET** | `/api/health` | Kiểm tra trạng thái hoạt động của hệ thống và mô hình Embedding local |

---

## 📝 Lưu Ý Triển Khai Thực Tế

1. **Chi phí API OpenAI**: Mỗi CV gửi lên sẽ thực hiện 2 lượt gọi mô hình (1 lượt để trích xuất thông tin có cấu trúc, 1 lượt để đối chiếu & đánh giá). Sử dụng các model nhỏ như `gpt-4o-mini` giúp tối ưu chi phí cho lượng hồ sơ lớn.
2. **File ảnh & PDF scan (OCR)**: `parser.py` đọc text trực tiếp từ PDF/DOCX/TXT/MD. Với file ảnh (`.png`, `.jpg`, `.jpeg`, `.webp`, tối đa 15MB) hoặc **file PDF scan không có lớp text**, `ocr.py` tự động render từng trang PDF sang ảnh PNG ngay trong RAM bằng `pypdfium2` (~144 DPI, kẹp cạnh dài tối đa `2048px`, giới hạn mặc định `OCR_MAX_PDF_PAGES=10` trang, không cần cài thêm Poppler/Tesseract trên hệ điều hành) rồi gọi OpenAI Vision để trích xuất chữ; bạn có thể tắt tính năng này bằng `ENABLE_OCR=false`.
3. **Bảo mật, Phân quyền & Ghi đồng thời trên PostgreSQL**: Hệ thống tích hợp xác thực JWT + cookie `HttpOnly` chống CSRF, giới hạn tốc độ đăng nhập/đăng ký, phân quyền 3 vai trò (`admin`, `recruiter`, `viewer`) và quyền sở hữu trên từng Job/CV. Dữ liệu lưu trên PostgreSQL 16 với Connection Pool (`psycopg_pool`), khóa mức dòng `SELECT ... FOR UPDATE` chống race-condition cho mã OTP 2FA và quản trị viên cuối cùng, cùng truy vấn Batch JSONB không bị N+1 query.
4. **Hàng đợi upload (Queue)**: CV được lưu tạm vào bảng PostgreSQL `upload_jobs` (cột `content`, xóa ngay khi xử lý xong) và xử lý bởi worker nền trong chính tiến trình backend, nên không cần Redis/Celery và không còn timeout HTTP khi nộp nhiều CV. Mỗi file thử lại tối đa `UPLOAD_MAX_ATTEMPTS` lần với lỗi tạm thời; lỗi do nội dung file (sai định dạng, OCR rỗng…) thất bại ngay. Việc `processing` bị treo (backend chết giữa chừng) tự quay lại hàng đợi sau `UPLOAD_STALE_SECONDS`. Khi cần mở rộng ngang hoặc hàng chục nghìn CV/ngày, có thể chuyển sang Celery/Redis; giao diện hàng đợi (`enqueue/claim/process_one`) được tách riêng trong `app/job/queue.py` để thay thế dễ dàng.
5. **Tương thích ngược API upload**: client cũ đọc `candidates`/`errors` ngay trong phản hồi sẽ không còn nhận kết quả ngay ở chế độ `async` (mặc định); hãy polling `GET /api/jobs/{id}/uploads` hoặc đặt `UPLOAD_MODE=inline`.

---

## 📄 Giấy phép

Dự án được phân phối dưới giấy phép MIT License — xem toàn văn trong file [`LICENSE`](./LICENSE). Bạn hoàn toàn có thể sử dụng và sửa đổi cho mục đích nội bộ hoặc thương mại.
