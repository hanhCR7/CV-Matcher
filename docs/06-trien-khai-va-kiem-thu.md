# CHƯƠNG 6. TRIỂN KHAI VÀ KIỂM THỬ

Chương này trình bày yêu cầu môi trường, cấu hình hệ thống, quy trình triển khai (cả phát triển cục bộ lẫn Docker Compose), đường ống tích hợp liên tục (*Continuous Integration* — CI), danh mục kiểm thử tự động hiện có và kết quả đánh giá thực nghiệm bộ chấm điểm lai (*Hybrid Matching*).

---

## 6.1. Yêu cầu môi trường và cấu hình hệ thống

Để vận hành hệ thống **CV-JD Matcher**, môi trường triển khai cần đáp ứng các thành phần theo `docker-compose.yml`, `backend/docker/Dockerfile` và `frontend/Dockerfile`:

- **Chạy bằng Docker Compose (khuyến nghị):** Docker Engine và Docker Compose v2 để khởi tạo trọn bộ ba container `db` (`postgres:16-alpine`), `backend` (`python:3.12-slim` kèm PyTorch CPU) và `frontend` (`node:22-alpine`).
- **Chạy phát triển kết hợp (*Hybrid Dev*):** Python 3.12 (cùng `backend/venv`), Node.js 22 / npm, và Docker để chạy riêng container PostgreSQL ở cổng `5433` (`docker-compose.yml:11-12`, tránh xung đột với PostgreSQL mặc định trên cổng `5432` của máy chủ).

Tệp cấu hình mẫu đặt tại `backend/.env.example`. Người triển khai sao chép thành `backend/.env` và cung cấp tối thiểu khóa API và tên mô hình OpenAI (`OPENAI_API_KEY`, `OPENAI_MODEL`), chuỗi kết nối `DATABASE_URL`, cùng khóa bí mật `JWT_SECRET` (nên đặt chuỗi ngẫu nhiên dài khi chạy thực tế để tránh mất phiên khi khởi động lại, `backend/app/auth/security.py:82-90`). Danh mục đầy đủ các biến môi trường (không kèm giá trị bí mật) được tổng hợp tại **Phụ lục A**.

---

## 6.2. Triển khai phát triển cục bộ và Docker Compose

Dự án cung cấp tệp `Makefile` chuẩn hóa toàn bộ thao tác vận hành (`Makefile:1-162`):

1. **Cài đặt phụ thuộc:** Lệnh `make install` tạo môi trường ảo Python tại `backend/venv`, cài đặt `backend/requirements-dev.txt` và chạy `npm install` trong thư mục `frontend/`.
2. **Chạy phát triển (*Hybrid Dev*):** Lệnh `make dev` khởi động container PostgreSQL (`make db-up`), chạy migration mới nhất (`make migrate` → `alembic upgrade head`), rồi khởi chạy song song FastAPI (`uvicorn --reload`, cổng `8000`) và Next.js (`npm run dev`, cổng `3000`).
3. **Triển khai đầy đủ bằng Docker Compose:** Lệnh `make docker-up` thực thi `docker compose up -d --build`. Trình tự khởi động phụ thuộc vào kiểm tra sức khỏe (*healthcheck*):
   - Container `db` chạy `pg_isready` (`docker-compose.yml:16-20`) và tự tạo thêm cơ sở dữ liệu kiểm thử `cv_matcher_test` ở lần đầu khởi tạo qua `docker/postgres/init-multiple-dbs.sql`.
   - Container `backend` chạy `backend/docker/entrypoint.sh` (`alembic upgrade head` rồi `exec uvicorn app.main:app --host 0.0.0.0 --port 8000`) và kiểm tra sức khỏe qua `GET /api/health`.
   - Container `frontend` được biên dịch nhiều giai đoạn (*multi-stage build*) sang gói `standalone` với `BACKEND_URL=http://backend:8000` (`docker-compose.yml:50-54`, `frontend/Dockerfile:12-35`).
4. **Sao lưu và khôi phục:** Lệnh `make db-backup` xuất bản sao lưu nhị phân `pg_dump -Fc` vào thư mục `backups/` (`Makefile:86-90`).

---

## 6.3. Quy trình tích hợp liên tục (CI) và chuyển đổi dữ liệu

Tệp `.github/workflows/ci.yml` định nghĩa quy trình CI tự động kích hoạt khi đẩy mã lên nhánh `main`/`master` hoặc tạo *pull request*, gồm hai job chạy song song trên `ubuntu-latest`:

- **Job `backend` (`Backend (pytest + PostgreSQL)`):** Khởi tạo dịch vụ `postgres:16-alpine` với cơ sở dữ liệu `cv_matcher_test`, cài đặt Python 3.12 cùng PyTorch bản CPU (giảm dung lượng và thời gian tải), cài `requirements-dev.txt` và chạy `pytest -c pytest.ini tests -q` (`.github/workflows/ci.yml:13-47`).
- **Job `frontend` (`Frontend (lint + typecheck + build)`):** Thiết lập Node 22, chạy `npm ci`, `npm run lint`, kiểm tra kiểu tĩnh `npx tsc --noEmit` và biên dịch bản sản xuất `npm run build` với `BACKEND_URL=http://127.0.0.1:8000` (`.github/workflows/ci.yml:49-68`).

Đối với các bản triển khai cũ từng dùng SQLite (`backups/legacy-sqlite/cv_matcher.db`), dự án cung cấp script `backend/scripts/migrate_sqlite_to_postgres.py` (gọi qua `make import-sqlite`). Script thực hiện chuyển đổi toàn bộ dữ liệu trong một giao dịch nguyên tử (*atomic transaction*), hỗ trợ schema cũ thiếu cột và đảm bảo tính lũy đẳng (*idempotent*) qua `ON CONFLICT DO UPDATE` (`backend/scripts/migrate_sqlite_to_postgres.py:1-12`).

---

## 6.4. Kiểm thử tự động hiện có

Thư mục `backend/tests/` chứa **21 tệp kiểm thử** với tổng cộng **188 hàm `test_*`** (3.449 dòng mã kiểm thử). Bảng 6.1 phân loại các bộ kiểm thử theo phạm vi chức năng.

| Nhóm kiểm thử | Các tệp kiểm thử (`backend/tests/`) | Số dòng | Phạm vi xác minh chính |
|---|---|---|---|
| **API & Phân quyền** | `test_api.py`, `test_job_permissions.py`, `test_auth_admin.py` | 506 | Kiểm tra luồng endpoint chính, RBAC (`admin`/`recruiter`/`viewer`), bảo vệ `admin` cuối cùng. |
| **Xác thực & Bảo mật** | `test_cookie_auth.py`, `test_session_security.py`, `test_otp_login.py`, `test_safety.py` | 451 | Cookie `HttpOnly`, CSRF *double-submit*, thu hồi token bằng `token_version`, 2FA OTP, phát hiện *Prompt Injection*. |
| **Tài liệu & AI** | `test_parser.py`, `test_ocr.py`, `test_extractor.py`, `test_embeddings.py`, `test_matcher.py`, `test_scoring_weights.py` | 942 | Đọc PDF/DOCX/TXT/ảnh, OCR bằng `pypdfium2`, sửa lỗi JSON LLM, tính cosine/fallback, tái tính điểm trọng số. |
| **Nghiệp vụ tuyển dụng** | `test_candidate_pipeline.py`, `test_interview_guide.py`, `test_csv_export.py`, `test_audit_and_email.py` | 1.013 | Vòng đời ứng viên, *auto-triage*, sinh câu hỏi phỏng vấn, xuất CSV BOM chống *Formula Injection*, gửi email & Audit Log. |
| **Lưu trữ & Hàng đợi** | `test_storage.py`, `test_upload_queue.py`, `test_postgres_migration.py`, `test_eval_dataset.py` | 537 | Giao dịch PostgreSQL, `FOR UPDATE SKIP LOCKED`, retry/khôi phục job treo, di chuyển dữ liệu SQLite → PostgreSQL, tính hợp lệ `dataset.json`. |

*Bảng 6.1. Thống kê các bộ kiểm thử tự động phía Backend (tổng 21 tệp, 188 hàm `test_*`).*

### Kết quả thực thi kiểm thử

Bảng 6.2 ghi nhận kết quả chạy trực tiếp bộ kiểm thử phía Backend bằng lệnh `./venv/bin/python -m pytest -c pytest.ini tests -q --tb=no` ngày `2026-12-23` tại commit `ec30ff5`.

| Hạng mục | Giá trị | Ghi chú |
|---|---|---|
| Ngày chạy / Commit | `2026-12-23` / `ec30ff5` | Môi trường Python 3.12 (`backend/venv`) |
| Tổng số test vượt qua (`passed`) | **137** | Các kiểm thử đơn vị và tích hợp không cần kết nối DB trực tiếp |
| Số test lỗi (`errors`) | **83** | Đều do thiếu phiên dịch vụ PostgreSQL (`psycopg.OperationalError`) khi chưa bật container `db` |
| Số test bỏ qua (`skipped`) | **0** | Không có test bị bỏ qua |
| Thời gian chạy | `1.18s` | Không tính bước khởi tạo container PostgreSQL |

*Bảng 6.2. Kết quả chạy kiểm thử tự động phía Backend.*

Toàn bộ 83 test yêu cầu PostgreSQL (gồm `test_storage.py`, `test_upload_queue.py`, `test_postgres_migration.py`, `test_scoring_weights.py`, `test_session_security.py`...) được thiết kế để chạy cùng dịch vụ `postgres:16-alpine` thông qua `make test` hoặc GitHub Actions [4], [6].

---

## 6.5. Đánh giá bộ chấm điểm Hybrid trên tập dữ liệu có nhãn

Dự án tích hợp sẵn công cụ đánh giá tại `backend/eval/run_eval.py` cùng tập dữ liệu kiểm chuẩn `backend/eval/dataset.json` gồm **30 cặp CV–JD có nhãn** (`nofit = 13`, `maybe = 11`, `fit = 6`) được tạo sẵn trong kho mã nguồn để kiểm thử thuật toán xếp hạng (`fit` > `maybe` > `nofit`). Dữ liệu gồm các hồ sơ tổng hợp/ẩn danh phục vụ đánh giá nội bộ; điểm thành phần *live* đã được lưu tại `backend/eval/scores.json`.

Kết quả chạy lệnh kiểm chứng thực tế:

```bash
cd backend && ./venv/bin/python -m eval.run_eval --scores eval/scores.json
```

được tổng hợp trong Bảng 6.3.

| Trọng số Embedding $w$ (%) | Spearman $\rho$ | AUC (`fit`/`nofit`) | AUC (`maybe`/`nofit`) | Accuracy (ngưỡng 75/50) | Accuracy tốt nhất | Ngưỡng `fit`/`maybe` tốt nhất |
|---|---|---|---|---|---|---|
| 0 (chỉ LLM) | 0.888 | 1.000 | 0.944 | 0.800 | 0.900 | 75 / 20 |
| 20 | 0.889 | 1.000 | 0.951 | 0.867 | 0.900 | 75 / 35 |
| **40 (mặc định)** | **0.894** | **1.000** | **0.958** | **0.867** | **0.933** | **75 / 30** |
| 60 | 0.880 | 1.000 | 0.941 | 0.867 | 0.933 | 75 / 35 |
| 80 | 0.874 | 1.000 | 0.934 | 0.867 | 0.933 | 75 / 40 |
| 100 (chỉ Embedding) | 0.874 | 1.000 | 0.934 | 0.867 | 0.933 | 75 / 45 |

*Bảng 6.3. Kết quả đánh giá bộ chấm điểm Hybrid trên 30 cặp CV–JD (`backend/eval/scores.json`).*

Từ Bảng 6.3 có thể rút ra ba nhận xét thận trọng dựa trên quy mô tập mẫu nhỏ (30 cặp):

1. **So sánh phương pháp lai với thành phần đơn lẻ:** Trọng số mặc định `w = 40%` đạt hệ số tương quan hạng Spearman cao nhất (`0.894`) và `AUC maybe/nofit = 0.958`. Tuy nhiên, mức chênh lệch `AUC maybe/nofit` giữa `w = 40%` (`0.958`) và chỉ LLM (`0.944`) chỉ tương đương khoảng `2 / 143` cặp (`11 × 13 = 143` cặp `maybe–nofit`). Tương tự, độ chính xác `Accuracy (75/50)` và `Accuracy tốt nhất` của phương pháp lai (`0.867` / `0.933`) **bằng** với phương pháp chỉ dùng Embedding (`w = 100%`). Do đó, kết quả hiện tại cho thấy tín hiệu kết hợp *có xu hướng ổn định hơn*, nhưng chưa đủ cơ sở thống kê để khẳng định vượt trội đáng kể so với mô hình đơn lẻ.
2. **Độ phân tách nhóm `fit` và `nofit`:** Mọi trọng số trong lưới quét đều đạt `AUC fit/nofit = 1.000` trên tập 30 cặp. Phân bố 4 mức khuyến nghị `90/75/50` tại `w = 40%` là: `>= 90`: 6 cặp; `75–90`: 0 cặp; `50–75`: 7 cặp; `< 50`: 17 cặp.
3. **Lưu ý về việc chọn ngưỡng:** Các ngưỡng “tốt nhất” (ví dụ `75/30` cho `w = 40%`) được quét trực tiếp trên chính tập đánh giá 30 cặp nên có nguy cơ quá khớp (*overfitting*). Hệ thống tiếp tục giữ ngưỡng mặc định **`75/50`** (cân nhắc từ 50 điểm) nhằm bảo đảm tính diễn giải tự nhiên trên thang điểm 100 và tránh hạ thấp tiêu chuẩn lọc quá mức khi chưa có tập kiểm tra (*test set*) độc lập. Không có cặp nào trong 30 cặp mẫu bị lệch điểm Embedding – LLM từ 35 điểm trở lên (`0/30`).
