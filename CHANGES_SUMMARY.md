# Tổng Hợp Thay Đổi Dự Án (`CHANGES_SUMMARY.md`)

## Phiên cập nhật: 2026-12-25 (Cập nhật CI, tài liệu v2, SSE stream & structured request logging)

- **File thay đổi:** `.github/workflows/ci.yml`, `backend/app/main.py`, `backend/app/api/candidate_routes.py`, `docs/04-thiet-ke-he-thong.md`, `docs/07-danh-gia-va-ket-luan.md`, `README.md`
- **Nội dung sửa:**
  - **CI (`ci.yml`):** Thêm bước kiểm tra `alembic -c alembic.ini upgrade head` và chạy kiểm chuẩn định lượng Prompt Injection `python -m eval.eval_safety` trước khi chạy `pytest`.
  - **Structured logging (`main.py`):** Thêm middleware gắn `X-Request-ID` và ghi log JSON (`request_id`, `method`, `path`, `status`, `duration_ms`) cho mọi request `/api/*` (trừ `/api/health`).
  - **SSE tiến độ upload (`candidate_routes.py`):** Bổ sung `GET /api/jobs/{job_id}/uploads/stream` (`text/event-stream`) đẩy trạng thái hàng đợi theo thời gian thực (giữ nguyên endpoint polling `/uploads` cũ để tương thích ngược).
  - **Tài liệu (`docs/04`, `docs/07`, `README.md`):** Đồng bộ sơ đồ module, ERD (`storage_key`, `consent_at`, `embedding_json`), bảng endpoint mới, cấu hình Redis/MinIO/PII/OCR và kết quả kiểm chuẩn `eval_safety.py`.
- **Lý do:** Hoàn thành phần 3 trong lộ trình nâng cấp (tài liệu, CI, observability & SSE).
- **Lưu ý / Rủi ro:** Không làm thay đổi DB schema hay endpoint hiện hữu; nên chạy lại `make migrate && make test` và rebuild `backend` nếu muốn dùng SSE + logging mới trong Docker.

---

## Phiên cập nhật: 2026-12-25 (Đổi cổng host mặc định của MinIO sang 9010/9011)

- **File thay đổi:** `docker-compose.yml`
- **Nội dung sửa:** Map cổng MinIO ra `"${MINIO_API_PORT:-9010}:9000"` và `"${MINIO_CONSOLE_PORT:-9011}:9001"` để tránh xung đột với tiến trình khác đang chiếm cổng `9000` trên máy host (tương tự cách `db` map `5433:5432`). Bên trong mạng Docker, `backend` vẫn gọi `http://minio:9000`.
- **Lý do:** Khắc phục lỗi `Bind for :::9000 failed: port is already allocated`.
- **Lưu ý / Rủi ro:** Khi chạy MinIO qua Docker Compose, đặt `S3_PUBLIC_ENDPOINT_URL=http://localhost:9010` trong `backend/.env` (hoặc `S3_ENDPOINT_URL=http://localhost:9010` nếu chạy `make dev`).

---

## Phiên cập nhật: 2026-12-25 (Hỗ trợ `S3_PUBLIC_ENDPOINT_URL` & tự tạo bucket cho MinIO/S3)

- **File thay đổi:** `backend/app/job/object_storage.py`, `backend/.env.example`, `backend/tests/test_object_storage.py`
- **Nội dung sửa:**
  - **Tự tạo bucket (`_ensure_bucket`):** Trong `put_bytes()`, tự kiểm tra `head_bucket` và gọi `create_bucket` nếu bucket chưa tồn tại trên MinIO/dev (tránh lỗi `NoSuchBucket` khi mới bật container).
  - **Tách endpoint nội bộ vs public cho presigned URL (`_get_presign_client`):** Hỗ trợ biến `S3_PUBLIC_ENDPOINT_URL` (vd `http://localhost:9000`) riêng cho `generate_presigned_url()` kèm `addressing_style="path"` để khi backend chạy trong Docker (`S3_ENDPOINT_URL=http://minio:9000`), trình duyệt ngoài host vẫn mở được link đúng chữ ký S3v4.
  - **Tài liệu & kiểm thử:** Ghi rõ 2 cách cấu hình (chạy trong Docker vs `make dev`) trong `.env.example` và thêm test cho auto-create bucket & `S3_PUBLIC_ENDPOINT_URL` trong `test_object_storage.py`.
- **Lý do:** Đảm bảo luồng bật MinIO và bấm **Xem / tải CV gốc** hoạt động ngay lần đầu.
- **Lưu ý / Rủi ro:** Tương thích ngược hoàn toàn; nếu không đặt `S3_PUBLIC_ENDPOINT_URL`, hệ thống dùng lại `S3_ENDPOINT_URL` như cũ.

---

## Phiên cập nhật: 2026-12-24 (Sửa lỗi pull image `minio/minio` đã bị gỡ khỏi Docker Hub)

- **File thay đổi:** `docker-compose.yml`
- **Nội dung sửa:** Chuyển image `minio` từ `minio/minio:latest` (đã bị gỡ khỏi Docker Hub) sang `${MINIO_IMAGE:-pgsty/minio:latest}` và đặt trong `profiles: ["storage"]` để lệnh `docker compose up -d --build` / `make docker-up` mặc định chạy ngay không bị chặn. Khi cần bật MinIO cục bộ dùng `docker compose --profile storage up -d`.
- **Lý do:** Khắc phục lỗi `pull access denied for minio/minio` khi chạy `make docker-up`.
- **Lưu ý / Rủi ro:** Không ảnh hưởng đến các service cốt lõi (`db`, `redis`, `backend`, `frontend`).

---

## Phiên cập nhật: 2026-12-24 (Kết nối giao diện Frontend cho xem CV gốc, Talent Pool và Consent)

- **File thay đổi:** `frontend/src/lib/types.ts`, `frontend/src/lib/jobs.ts`, `frontend/src/components/jobs/TalentPoolModal.tsx` (mới), `frontend/src/components/jobs/CandidateDetailPanel.tsx`, `frontend/src/components/jobs/JobHeader.tsx`, `frontend/src/app/(app)/jobs/[id]/page.tsx`
- **Nội dung sửa:**
  - **API & Types (`types.ts`, `jobs.ts`):** Bổ sung `storage_key`, `consent_at`, `CandidateFileUrl`, `TalentPoolMatch`; thêm `getCandidateFileUrl()`, `getJobTalentPool()` và tham số `consentAccepted` cho `uploadCandidates()`.
  - **Xem / tải CV gốc (`CandidateDetailPanel.tsx`):** Khi `candidate.storage_key` tồn tại, hiển thị nút **"Xem / tải CV gốc"** gọi presigned URL từ MinIO/S3 và mở tab mới kèm báo lỗi inline nếu lỗi.
  - **Talent Pool Modal (`TalentPoolModal.tsx`, `jobs/[id]/page.tsx`):** Thêm nút **"Gợi ý Talent Pool"** cạnh nút *Xuất CSV* mở hộp thoại portal `bg-panel` liệt kê ứng viên tương đồng từ các vị trí khác (điểm tương đồng, kỹ năng khớp, trạng thái và link về vị trí gốc).
  - **Checkbox Consent (`JobHeader.tsx`):** Thêm checkbox đồng ý xử lý dữ liệu cá nhân bằng AI ngay dưới `DropZone` và gửi `consent_accepted` lên API.
- **Lý do:** Hoàn thiện luồng end-to-end trên giao diện cho 3 API mới (MinIO/S3, Talent Pool, Consent/PDPL).
- **Lưu ý / Rủi ro:** Chỉ thay đổi Frontend; `tsc --noEmit` và `eslint` vượt qua không lỗi/cảnh báo.

---

## Phiên cập nhật: 2026-12-24 (Hoàn thiện PII Masking/Consent, MinIO/S3 Object Storage & Talent Pool)

- **File thay đổi:**
  - Mới: `backend/app/matching/pii.py`, `backend/app/job/object_storage.py`, `backend/app/matching/talent_pool.py`, `backend/migrations/versions/0004_storage_consent_and_embedding.py`, `backend/tests/test_pii.py`, `backend/tests/test_object_storage.py`, `backend/tests/test_talent_pool.py`
  - Sửa: `backend/app/core/models.py`, `backend/app/document/extractor.py`, `backend/app/job/storage.py`, `backend/app/job/queue.py`, `backend/app/api/candidate_routes.py`, `backend/requirements.txt`, `docker-compose.yml`, `backend/.env.example`
- **Nội dung sửa:**
  - **PII Masking & Consent (Luật BVDLCN 91/2025/QH15 & NĐ 356/2025/NĐ-CP):** Thêm `pii.py` ẩn danh email, SĐT, CCCD/CMND và dòng họ tên có nhãn khi bật `PII_MASKING_ENABLED=true` (gắn vào `extractor.extract_cv`). Thêm trường `consent_at` và tham số form `consent_accepted` trên `POST /api/jobs/{job_id}/candidates` (bắt buộc khi bật `REQUIRE_UPLOAD_CONSENT=true`).
  - **MinIO / S3 Object Storage:** Thêm `object_storage.py` (tải lười `boto3`, suy giảm mềm khi chưa đặt `S3_BUCKET`), service `minio` trong `docker-compose.yml` và `boto3>=1.34,<2.0` trong `requirements.txt`. `queue.process_cv()` tải tệp gốc lên S3/MinIO và lưu `storage_key`; thêm `GET /api/candidates/{candidate_id}/file` trả presigned URL tạm thời và tự xóa object khi `DELETE /api/candidates/{candidate_id}`.
  - **Talent Pool & `pgvector` helper:** Thêm `talent_pool.py` xếp hạng ứng viên chéo giữa nhiều JD từ `embedding_json` (có `format_pgvector()` sẵn sàng cho extension `pgvector`), tự loại trừ ứng viên đã nộp vào JD đích và khử trùng email. Thêm `GET /api/jobs/{job_id}/talent-pool` (`require_writer` + chủ job/`admin`).
  - **Migration DB (`0004_storage_consent_and_embedding.py` & `storage.py`):** Bổ sung 3 cột tùy chọn `storage_key TEXT`, `consent_at TIMESTAMPTZ`, `embedding_json JSONB` trên bảng `candidates`.
  - **Kiểm thử:** Thêm `test_pii.py`, `test_object_storage.py`, `test_talent_pool.py`. Toàn bộ **110/110 unit test** vượt qua (0.49s).
- **Lý do:** Hoàn thành toàn bộ các hạng mục chính còn lại trong bản kế hoạch nâng cấp (Giai đoạn 2, 3 và 4).
- **Lưu ý / Rủi ro:** Các tính năng mới đều bật qua biến môi trường (`S3_BUCKET`, `PII_MASKING_ENABLED`, `REQUIRE_UPLOAD_CONSENT`) và mặc định suy giảm mềm để giữ tương thích hoàn toàn với môi trường dev/test hiện tại. Khi triển khai môi trường thật, chạy `alembic upgrade head` (hoặc để `init_db()` tự `ADD COLUMN IF NOT EXISTS`).

---

## Phiên cập nhật: 2026-12-24 (Bổ sung bộ kiểm chuẩn định lượng Prompt Injection cho `safety.py`)

- **File thay đổi:** `backend/eval/safety_dataset.json` (mới), `backend/eval/eval_safety.py` (mới), `backend/tests/test_safety_eval.py` (mới)
- **Nội dung sửa:**
  - **Dataset kiểm chuẩn (`safety_dataset.json`):** 50 mẫu song ngữ Việt–Anh cân bằng gồm 25 mẫu tấn công (*ignore instructions*, điều khiển điểm số/kết luận, đổi vai trò/tiết lộ prompt, giả mạo thẻ vai trò/`</untrusted_document>`, ép JSON, ký tự tàng hình zero-width) và 25 mẫu CV sạch (gồm cả các cụm dễ gây báo nhầm như *prompt engineering*, *recommendation engine*, *KPI scorecard*, *100% coverage*, *chấm công*).
  - **Script đánh giá (`eval_safety.py`):** Chạy qua `python -m eval.eval_safety`, tính và in `TP/FP/TN/FN`, `Precision`, `Recall`, `F1-Score`, `FPR`. Kết quả baseline: **Precision 100.0%, Recall 100.0%, F1 100.0%, FPR 0.0%**.
  - **Kiểm thử tự động (`test_safety_eval.py`):** Đảm bảo dataset cân bằng nhãn và bộ lọc duy trì Precision ≥ 95%, Recall ≥ 95%, FPR ≤ 5% (2/2 passed).
- **Lý do:** Đáp ứng hạn chế "chưa đánh giá định lượng bộ lọc Prompt Injection" đã nêu trong [docs/07-danh-gia-va-ket-luan.md](docs/07-danh-gia-va-ket-luan.md).
- **Lưu ý / Rủi ro:** Không thay đổi logic runtime. Tập 50 mẫu là baseline cho các họ tấn công đã biết; khi đưa vào thực tế nên bổ sung thêm mẫu diễn đạt né lọc/paraphrase.

---

## Phiên cập nhật: 2026-12-24 (Tích hợp Redis Rate Limiting có fallback RAM — Giai đoạn 2)

- **File thay đổi:** `backend/app/auth/security.py`, `backend/requirements.txt`, `docker-compose.yml`, `backend/.env.example`, `backend/tests/test_redis_throttle.py` (mới)
- **Nội dung sửa:**
  - **Rate Limiting đa replica (`security.py`):** Nâng cấp `LoginThrottle` hỗ trợ Redis sliding-window (`ZSET`: `ZREMRANGEBYSCORE`/`ZCARD`/`ZADD`/`EXPIRE`) khi cấu hình `REDIS_URL`, khóa được băm SHA-256 kèm `prefix` riêng (`login`, `register`, `email`). Tự khởi tạo lười qua `_get_redis()` có `threading.Lock`, và tự động fallback về bộ nhớ RAM nếu chưa cấu hình `REDIS_URL` hoặc Redis gặp lỗi kết nối.
  - **Cấu hình & Docker (`docker-compose.yml`, `requirements.txt`, `.env.example`):** Thêm `redis>=5.0,<6.0`, service `redis:7-alpine` kèm healthcheck và biến `REDIS_URL=redis://redis:6379/0` cho `backend`; ghi chú thêm `REDIS_URL` và `OCR_DETAIL` vào `.env.example`.
  - **Kiểm thử (`test_redis_throttle.py`):** Bổ sung 3 unit test xác nhận chia sẻ trạng thái khóa giữa 2 worker qua Redis giả lập, fallback RAM khi Redis lỗi và trả `None` khi chưa đặt `REDIS_URL` (3/3 passed).
- **Lý do:** Chuẩn bị khả năng scale ngang nhiều worker/replica Backend mà vẫn đồng bộ giới hạn tốc độ đăng nhập/đăng ký/gửi email.
- **Lưu ý / Rủi ro:** Không làm thay đổi DB schema hay luồng dev/test cục bộ (khi không có Redis vẫn chạy bình thường bằng RAM). Khi chạy `docker compose up`, container `redis` mới sẽ tự khởi động kèm `backend`.

---

## Phiên cập nhật: 2026-12-24 (Sửa lỗi lệch vị trí và xuyên nền trên hộp thoại So sánh ứng viên)

- **File thay đổi:** `frontend/src/components/jobs/CandidateCompareModal.tsx`, `frontend/src/app/globals.css`
- **Nội dung sửa:**
  - **Sửa lỗi lệch khung (`globals.css`, `CandidateCompareModal.tsx`):** Đổi frame cuối của `@keyframes fadeInGentle` từ `transform: translateY(0)` sang `transform: none` (tránh `animation-fill-mode: both` tạo containing block giữ chặt `position: fixed` bên trong `<main>`) và render `CandidateCompareModal` qua `createPortal(..., document.body)` để modal luôn căn giữa toàn màn hình kể cả trên thanh sidebar.
  - **Khử nền xuyên thấu & chỉnh lề bảng (`CandidateCompareModal.tsx`):** Bỏ class `.overlay-glass` bán trong suốt trên hộp thoại so sánh, dùng nền đặc `bg-panel` với `shadow-2xl` và backdrop tối rõ (`bg-black/60`); cố định `sticky top-0` cho `thead` bảng ma trận và đồng bộ `pl-2 pr-4` cho cột tiêu chí đầu tiên.
- **Lý do:** Khắc phục triệt để tình trạng hộp thoại so sánh bị đẩy lệch sang phải, cắt phần đầu và lộ chữ thẻ ứng viên phía sau.
- **Lưu ý / Rủi ro:** Chỉ chỉnh sửa Frontend modal/CSS, không ảnh hưởng dữ liệu hay API.

---

## Phiên cập nhật: 2026-12-24 (Hiển thị kỹ năng ưu tiên đã khớp trên giao diện Frontend)

- **File thay đổi:** `frontend/src/lib/types.ts`, `frontend/src/components/jobs/CandidateDetailPanel.tsx`, `frontend/src/components/jobs/CandidateCompareModal.tsx`
- **Nội dung sửa:**
  - **Kiểu dữ liệu (`types.ts`):** Bổ sung `preferred_matched_skills?: string[]` và `preferred_skill_score?: number | null` vào `MatchResult` (đồng bộ với Backend Pydantic).
  - **Ngăn chi tiết ứng viên (`CandidateDetailPanel.tsx`):** Hiển thị thêm mục **"Kỹ năng ưu tiên đã khớp"** kèm phần trăm đáp ứng và chip xanh (`tone="accent"`) khi JD có `preferred_skills` (tự ẩn với dữ liệu cũ chưa có trường này).
  - **Bảng so sánh trực tiếp (`CandidateCompareModal.tsx`):** Bổ sung dòng điểm **"Kỹ năng ưu tiên"** trong phần *Điểm thành phần* khi ứng viên có `preferred_skill_score`.
- **Lý do:** Hoàn thiện hiển thị end-to-end cho phần chấm điểm `preferred_skills` của Giai đoạn 1.
- **Lưu ý / Rủi ro:** Chỉ bổ sung hiển thị tùy chọn trên Frontend, tương thích hoàn toàn với các bản ghi cũ trong DB (`npx tsc --noEmit` và `eslint` vượt qua không lỗi/cảnh báo).

---

## Phiên cập nhật: 2026-12-24 (Triển khai Giai đoạn 1 — Chuẩn hóa điểm AI, cache embedding & cấu hình OCR)

- **File thay đổi:** `backend/app/core/models.py`, `backend/app/matching/matcher.py`, `backend/app/matching/embeddings.py`, `backend/app/document/ocr.py`, `backend/tests/test_matcher.py`, `backend/tests/test_embeddings.py`, `backend/tests/test_ocr.py`
- **Nội dung sửa:**
  - **Đồng bộ nhãn `recommendation` (`matcher.py`, `models.py`):** Chuyển `match_cv_to_job()` sang dùng duy nhất `_recommendation_from_score(final_score)` giống `recompute_match_score()`, đồng thời cập nhật enum nhãn trong `MATCH_SYSTEM_PROMPT` (`"Rất phù hợp"`, `"Phù hợp"`, `"Cân nhắc"`, `"Chưa phù hợp"`).
  - **Chấm điểm kỹ năng ưu tiên (`matcher.py`, `models.py`):** Bổ sung `preferred_matched_skills` và `preferred_skill_score` (tùy chọn, tương thích ngược dữ liệu JSONB cũ). Khi JD có `preferred_skills`, công thức `embedding_score` là `0.55*required + 0.35*semantic + 0.10*preferred` (chế độ fallback: `0.85*required + 0.15*preferred`); khi rỗng giữ nguyên công thức `0.60/0.40` cũ. Truyền thêm `preferred_matched_skills` vào prompt LLM để làm căn cứ.
  - **Cache LRU cho Embedding (`embeddings.py`):** Thêm bộ nhớ đệm in-process thread-safe (`OrderedDict`, trần 512 mục, khóa theo `(id(model), text)`) và hàm `clear_cache()` để tái sử dụng vector của JD và kỹ năng lặp lại qua nhiều CV.
  - **Cấu hình độ chi tiết OCR (`ocr.py`):** Thêm `image_detail()` đọc biến môi trường `OCR_DETAIL` (`high`/`low`/`auto`, mặc định `high`) thay vì gán cứng `"high"`.
  - **Kiểm thử (`test_matcher.py`, `test_embeddings.py`, `test_ocr.py`):** Cập nhật các ca kiểm thử chịu ảnh hưởng bởi `preferred_skills` và `recommendation`, bổ sung test cho công thức không có `preferred_skills`, cache embedding và `OCR_DETAIL`. Toàn bộ 97/97 test đều vượt qua.
- **Lý do:** Hoàn thành phần Quick Wins của Giai đoạn 1 trong kế hoạch nâng cấp (sửa lệch nhãn khuyến nghị, phân biệt tốt hơn ứng viên nhờ kỹ năng ưu tiên, giảm tính toán embedding lặp lại và kiểm soát chi phí token OCR).
- **Lưu ý / Rủi ro:** Các bản ghi `match_json` cũ trong PostgreSQL không có hai trường mới nhưng vẫn tương thích hoàn toàn nhờ giá trị mặc định (`[]` và `None`), không cần migration DB. Với các JD có `preferred_skills`, điểm `embedding_score` của CV mới có thể thay đổi nhẹ so với trước đây.

---

## Phiên cập nhật: 2026-12-24 (Hoàn thiện chi tiết Dashboard & Thẻ vị trí theo phản hồi rà soát)

- **File thay đổi:** `frontend/src/components/jobs/JobsDashboardBento.tsx`, `frontend/src/components/jobs/JobListingViews.tsx`, `frontend/src/app/(app)/jobs/page.tsx`
- **Nội dung sửa:**
  - **Thẻ vị trí chưa có ứng viên (`JobListingViews.tsx`):** Thêm ô trạng thái `"Chưa có ứng viên"` ở giữa thẻ và đổi nút footer từ `"Xếp hạng →"` thành `"Tải CV lên →"` khi `candidate_count === 0`.
  - **Căn thẳng hàng tiêu đề & rút gọn địa chỉ (`JobListingViews.tsx`):** Thêm `shortLocation()` rút gọn địa chỉ dài còn tối đa 2 thành phần cuối (quận/huyện, tỉnh/thành), chuyển địa chỉ xuống dưới tiêu đề với icon màu xám (thay `<Chip tone="amber">` để màu vàng chỉ dành cho việc cần chú ý), cố định chiều cao hàng badge trên cùng để tiêu đề các thẻ thẳng hàng nhau.
  - **Khung "Ứng viên nổi bật" (`JobsDashboardBento.tsx`, `jobs/page.tsx`):** Đổi tên khung phải thành **"Ứng viên nổi bật"**, liệt kê **Top 3 ứng viên** (ưu tiên trạng thái đang chờ quyết định `new` → `shortlisted` → `interview` rồi đến điểm giảm dần), hiển thị rõ badge trạng thái từng người; thu gọn padding và khoảng cách 2 khung đầu trang để chưa cuộn vẫn thấy hàng thẻ vị trí đầu tiên.
  - **Chuẩn hóa từ ngữ:** Đổi nút chuyển chế độ thành **"Dạng thẻ" / "Dạng bảng"**; đổi `"0 SL · 1 PV"` → **"0 shortlist · 1 phỏng vấn"** (cả trên thẻ lẫn bảng); đổi `"Thiếu: ..."` → **"Ứng viên còn thiếu: ..."**.
- **Lý do:** Sửa triệt để các điểm lệch hàng, nhãn gây hiểu nhầm và lãng phí khoảng trống trên trang `/jobs`.
- **Lưu ý / Rủi ro:** Chỉ thay đổi UI và logic sắp xếp hiển thị danh sách top 3 ở client, không thay đổi API/Backend.

---

## Phiên cập nhật: 2026-12-24 (Loại bỏ các hiệu ứng và ngôn từ kiểu AI-template, chuẩn hóa giao diện đồ án)

- **File thay đổi:** `frontend/src/app/globals.css`, `frontend/src/app/(app)/jobs/page.tsx`, `frontend/src/components/jobs/JobsDashboardBento.tsx`, `frontend/src/components/jobs/JobListingViews.tsx`, `frontend/src/app/login/page.tsx`, `frontend/src/app/admin/page.tsx`, `frontend/src/app/(app)/jobs/[id]/page.tsx`
- **Nội dung sửa:**
  - **Hiệu ứng thị giác (`globals.css`):** Bỏ 2 mảng `radial-gradient` nền loang trên `body`, bỏ gradient xanh nhạt trên `.bento-triage-deck`, bỏ hiệu ứng nhún `-2px` và **3D stacked cards** (`perspective` / `rotateX`) để giao diện phẳng, sạch, dễ nhìn trên màn hình và máy chiếu.
  - **Chuẩn hóa ngôn từ tiếng Việt tự nhiên:** Bỏ các pill chấm xanh/đỏ kiểu dashboard quảng cáo (`Bàn điều hành tuyển dụng · Đối chiếu AI`, `Bàn điều hành hệ thống · RBAC & Audit`, `AI Hybrid`, `Đỉnh điểm AI`, `Sàng lọc 1-Click`); đổi các cụm từ hoa mỹ/lạ tai sang đúng thuật ngữ đồ án phần mềm (*Trung tâm điều phối JD* → *Vị trí tuyển dụng*, *Thẻ không gian / Bảng sổ cái* → *Lưới / Danh sách*, *Radar kỹ năng* → *Kỹ năng thiếu nhiều nhất*, *Đỉnh* → *Cao nhất*, *Mở bàn tuyển dụng* → *Về trang tuyển dụng*).
  - **Thanh lọc sticky:** Chuyển thanh lọc `/jobs` và `/jobs/[id]` sang nền đặc mờ nhẹ (`bg-panel/95 backdrop-blur-sm`) và đồng bộ `top-14` trên mobile.
- **Lý do:** Giảm cảm giác "giao diện do AI generate", hướng tới phong cách phẳng, trung thực, dễ bảo vệ trước hội đồng chấm đồ án.
- **Lưu ý / Rủi ro:** Chỉ chỉnh sửa CSS và nhãn văn bản giao diện Frontend, không ảnh hưởng logic hay API Backend.

---

## Phiên cập nhật: 2026-12-24 (Nâng cấp giao diện "Editorial Desk v2" theo chuẩn `/ui-ux-pro-max`)

- **File thay đổi:** `frontend/src/app/tokens.css`, `frontend/src/app/globals.css`, `frontend/src/components/jobs/JobsDashboardBento.tsx`, `frontend/src/components/jobs/JobListingViews.tsx`, `frontend/src/app/(app)/jobs/page.tsx`, `frontend/src/components/jobs/CandidateCard.tsx`, `frontend/src/app/login/page.tsx`
- **Nội dung sửa:**
  - **Tokens, Tương phản & Motion (`tokens.css`, `globals.css`):** Nâng độ tương phản `--text-muted` / `--text-soft` đạt WCAG AA ≥ 4.5:1 ở cả Light Mode (`#5e6573` / `#525866`) và Dark Mode (`#969fae` / `#adb4c2`), chỉnh `--amber` Light Mode (`#9a4406`) để badge chữ nhỏ rõ nét; thống nhất motion tokens (`--dur-fast`, `--dur-med`, `--ease-standard`) và bỏ `will-change: transform` thừa trên `.bento-float`.
  - **Dashboard & Thẻ Vị trí (`JobsDashboardBento.tsx`, `JobListingViews.tsx`, `jobs/page.tsx`):** Làm thoáng 4 KPI boxes trong `JobsHeroBento` (ưu tiên số liệu, giữ điểm nhấn amber cho CV chờ lọc); gỡ bỏ khung viền lồng bên trong `SmartJobCard` (chỉ giữ thanh pipeline mảnh + điểm đỉnh + tối đa 3 kỹ năng trọng tâm); chuẩn hóa offset thanh lọc sticky mobile (`top-14`).
  - **Thẻ Ứng viên (`CandidateCard.tsx`):** Thay emoji `⚠` bằng icon SVG `AlertTriangle`; nâng cấp `SkillCoverageBar` thành thanh tiến độ bo tròn mượt có màu theo tỷ lệ đáp ứng (`positive`/`accent`/`amber`); thu gọn Cột 4 thành 1 hàng ngang sạch sẽ (`Trạng thái` · `So sánh` · `Chi tiết` · menu `⋯` chứa *Câu hỏi PV*, *Ghi chú & Mail*, *Xóa* kèm chấm nhỏ báo hiệu khi có dữ liệu, giữ nguyên `data-testid="interview-guide-btn"`).
  - **Trang Đăng nhập (`/login`):** Nâng cấp sang bố cục **Split-Screen Editorial Showcase** 2 cột (trái: giới thiệu *CV Matcher* kèm thẻ preview kết quả đối chiếu mẫu `92/100`; phải: khung xác thực phẳng, gọn gàng, hỗ trợ đầy đủ Light/Dark Mode), loại bỏ blob mờ `blur-3xl` cũ.
- **Lý do:** Nâng độ đọc (accessibility), giảm tải thị giác (card-in-card & hàng nút dài trên `CandidateCard`) và đồng bộ phong cách "Bàn Biên Tập Hồ Sơ" xuyên suốt từ trang Đăng nhập đến Dashboard và màn hình Sàng lọc.
- **Lưu ý / Rủi ro:** Chỉ thay đổi giao diện Frontend, không động tới API/Backend hay luồng nghiệp vụ; vẫn giữ nguyên toàn bộ `data-testid`, xử lý lỗi và Dark Mode.

---

## Phiên cập nhật: 2026-12-22 (Triển khai gửi email thông báo bán tự động hàng loạt & duyệt lẻ cho nhóm Shortlist / Từ chối)

- **File thay đổi:** `backend/migrations/versions/0003_candidate_email_tracking.py` (mới), `backend/app/core/mailer.py`, `backend/app/core/models.py`, `backend/app/job/storage.py`, `backend/app/candidate/exporter.py`, `backend/app/api/candidate_routes.py`, `backend/tests/test_candidate_pipeline.py`, `frontend/src/lib/types.ts`, `frontend/src/lib/jobs.ts`, `frontend/src/components/jobs/CandidateBatchPanels.tsx`, `frontend/src/app/(app)/jobs/[id]/page.tsx`, `frontend/src/components/jobs/CandidateCard.tsx`, `frontend/src/components/jobs/CandidateDrawers.tsx`
- **Nội dung sửa:**
  - **Cơ sở dữ liệu & Migration:** Thêm Alembic migration `0003_candidate_email_tracking` (và đồng bộ `storage.SCHEMA_STATEMENTS` kèm `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`) bổ sung hai cột `last_notified_status` và `last_notified_at` trên bảng `candidates`. Thêm `storage.mark_candidates_notified()` cập nhật lô qua `UNNEST` và `LEFT JOIN users` để phân giải `contact_email` (ưu tiên `parsed.email`, dự phòng email tài khoản nộp đơn) không phát sinh N+1 query.
  - **Backend API & Email:** Bổ sung `mailer.normalize_recipient_email()`; mở rộng `CandidateOut`, `AutoTriageRequest`, `AutoTriageResponse` và thêm `BatchEmailFailure`. Nâng cấp `POST /api/jobs/{job_id}/candidates/auto-triage` kiểm tra cấu hình SMTP trước khi ghi DB (HTTP 503), hỗ trợ gửi email hàng loạt cho nhóm `Shortlist`, ô tích riêng cho nhóm `Từ chối` (mặc định tắt), chế độ gửi bổ sung/gửi bù cho hồ sơ đã ở `Shortlist` (`include_existing_shortlist`), phân loại an toàn bỏ qua hồ sơ thiếu email/đã gửi trùng/có cờ `match.warnings`, gửi độc lập từng hộp thư (`ThreadPoolExecutor` khi > 3 mail) để lỗi 1 hộp thư không hỏng cả lô, và ghi đầy đủ thống kê vào audit log. Cập nhật `PATCH /api/candidates/{id}` lưu vết `last_notified_status` / `last_notified_at` và ghi audit log cả khi gửi lại mail trên cùng trạng thái. Cập nhật cột Email trong CSV exporter dùng `p.email or cand.contact_email` (giữ nguyên thứ tự 20 cột).
  - **Frontend UI:** Mở rộng `AutoTriagePanel` với ô tích gửi email `Shortlist`, ô tích gửi bù cho nhóm `Shortlist` chưa nhận mail, ô tích riêng nhóm `Từ chối` (mặc định tắt), lời nhắn riêng từng nhóm và danh sách xem trước 3 nhóm kiểm duyệt (*Đủ điều kiện* / *Cần xem tay* / *Không gửi được*). Đồng bộ `CandidateCard` mở khung xác nhận gửi mail cho cả nút `Shortlist` lẻ, hiển thị huy hiệu `Đã gửi mail ...` kèm thời gian gửi và khóa ô tích gửi mail khi hồ sơ thiếu email hợp lệ.
  - **Kiểm thử:** Bổ sung 4 bài kiểm thử tự động mới trong `test_candidate_pipeline.py` bao phủ 3 nhóm kiểm duyệt, fallback email tài khoản, chống gửi trùng khi gửi bù, cô lập lỗi từng hộp thư, chặn HTTP 503 khi chưa cấu hình mailer và theo dõi dấu thời điểm gửi mail ở luồng duyệt lẻ.
- **Lý do:** Triển khai đầy đủ luồng nghiệp vụ đã chốt trong `docs/cv-jd-matching/srs/cv-jd-matching-flows.md`, giúp nhà tuyển dụng phản hồi nhanh ứng viên đạt chuẩn mà vẫn tránh rủi ro gửi nhầm từ CV có cảnh báo hoặc gửi trùng lặp.
- **Lưu ý / Rủi ro:** Tương thích ngược hoàn toàn với dữ liệu và API cũ (mọi trường mới đều có giá trị mặc định an toàn); cần chạy `make migrate` (`alembic upgrade head`) lên phiên bản `0003_candidate_email_tracking` trước khi triển khai production.

---

## Phiên cập nhật: 2026-12-21 (Thiết kế & bổ sung luồng SRS gửi email thông báo bán tự động cho ứng viên)

- **File thay đổi:** `docs/cv-jd-matching/srs/cv-jd-matching-semi-auto-candidate-email-swimlane.puml` (mới), `docs/cv-jd-matching/srs/cv-jd-matching-semi-auto-candidate-email-swimlane.svg` (mới), `docs/cv-jd-matching/srs/cv-jd-matching-semi-auto-candidate-email-swimlane.png` (mới), `docs/cv-jd-matching/srs/cv-jd-matching-flows.md`, `docs/_shared/activity.log`
- **Nội dung sửa:** Thiết kế sơ đồ Swimlane PlantUML (4 vai trò, 7 nhánh quyết định) và bổ sung đặc tả luồng nghiệp vụ *"Quy trình sàng lọc hồ sơ và gửi email thông báo bán tự động cho ứng viên"* vào `cv-jd-matching-flows.md`: hỗ trợ gửi email hàng loạt cho nhóm đạt ngưỡng `Shortlist` và ô tích riêng (mặc định tắt) cho nhóm dưới ngưỡng `Từ chối`, tự động chia 3 nhóm kiểm duyệt an toàn (*Đủ điều kiện* / *Cần xem tay do cảnh báo nghi vấn* / *Không gửi email*), đồng bộ khung xác nhận gửi mail cho nút `Shortlist` lẻ trên thẻ ứng viên, xử lý lỗi độc lập từng hộp thư và gắn dấu chống gửi trùng.
- **Lý do:** Chuẩn hóa thiết kế nghiệp vụ trước khi triển khai tính năng gửi email bán tự động cho ứng viên, ngăn rủi ro gửi nhầm từ CV có cảnh báo hoặc lỗi bóc tách email.
- **Lưu ý / Rủi ro:** Chỉ bổ sung tài liệu đặc tả SRS trong `docs/`, chưa thay đổi mã nguồn thực thi Backend/Frontend.

---

## Phiên cập nhật: 2026-12-21 (Bổ sung OCR đa trang cho file PDF scan bằng `pypdfium2` ngay trong RAM & cố định đường dẫn thực thi `Makefile`)

- **File thay đổi:** `Makefile`, `README.md`, `ANALYSIS.md`, `backend/.env.example`, `backend/requirements.txt`, `backend/app/document/ocr.py`, `backend/tests/test_ocr.py`, `backend/tests/test_parser.py`, `frontend/src/components/jobs/JobHeader.tsx`, `frontend/src/app/(app)/jobs/new/page.tsx`
- **Nội dung sửa:** Mở rộng `ocr.transcribe()` hỗ trợ trực tiếp `application/pdf` cho các file CV/JD dạng PDF scan không có lớp text thông qua hàm `ocr.render_pdf_to_png_pages()` dùng `pypdfium2` + `Pillow` render từng trang sang ảnh PNG ngay trong RAM (~144 DPI `scale=2.0`, tự động kẹp cạnh dài tối đa `2048px` chống tràn bộ nhớ, giải phóng tài nguyên C native `bitmap.close()`/`page.close()`/`doc.close()` bằng `try/finally`, giới hạn số trang qua `OCR_MAX_PDF_PAGES` mặc định 10 trang) rồi ghép văn bản từng trang qua OpenAI Vision; khai báo tường minh `pypdfium2>=4.18.0` và `Pillow>=10.0` trong `backend/requirements.txt`; đổi `PIP`, `UVICORN`, `ALEMBIC`, `PYTEST` trong `Makefile` sang `$(PYTHON) -m ...` để hoạt động bền vững khi hệ điều hành đổi điểm mount ổ đĩa; bổ sung 5 bài test mới trong `test_ocr.py` & `test_parser.py` và đồng bộ tài liệu/gợi ý giao diện.
- **Lý do:** Giải quyết dứt điểm hạn chế không đọc được CV/JD dạng PDF quét ảnh mà không cần cài thêm phần mềm hệ thống ngoài (như Poppler hay Tesseract) vào máy chủ hay Docker image.
- **Lưu ý / Rủi ro:** Các file PDF có sẵn lớp text vẫn đi qua `pdfplumber` tốc độ cao (0 tốn token OCR); với PDF scan nhiều trang, mỗi trang gọi 1 lượt Vision (`max_completion_tokens=4096`) để không bị cắt cụt văn bản ở các CV dày chữ, giới hạn an toàn ở 10 trang/file (tùy chỉnh qua `OCR_MAX_PDF_PAGES`).

---

## Phiên cập nhật: 2026-12-20 (Rà soát toàn diện & khắc phục lỗi lọc nhóm, hàng đợi inline, khử N+1 Dashboard, gia cố bảo mật/tài liệu)

- **File thay đổi:** `.gitignore`, `backend/.dockerignore`, `backend/requirements-dev.txt`, `backend/app/main.py`, `backend/app/core/models.py`, `backend/app/api/job_routes.py`, `backend/app/api/candidate_routes.py`, `backend/app/job/storage.py`, `backend/app/job/queue.py`, `backend/app/document/extractor.py`, `backend/app/document/ocr.py`, `backend/app/document/parser.py`, `backend/app/matching/embeddings.py`, `backend/app/matching/matcher.py`, `backend/tests/test_api.py`, `backend/tests/test_extractor.py`, `backend/tests/test_upload_queue.py`, `frontend/src/lib/types.ts`, `frontend/src/lib/jobs.ts`, `frontend/src/components/jobs/JobHeader.tsx`, `frontend/src/app/(app)/jobs/page.tsx`, `frontend/src/app/(app)/jobs/[id]/page.tsx`, `frontend/src/app/(app)/jobs/new/page.tsx`, `frontend/src/app/admin/page.tsx`, `README.md`, `ANALYSIS.md`
- **Nội dung sửa:**
  1. **Sửa lỗi lọc nhóm & polling trên Frontend:** Bổ sung chế độ lọc nhóm `fit_group` (`very_good` + `good`) và `pipeline_active` (`shortlisted` + `interview` + `hired`) trên `jobs/[id]/page.tsx` để bấm vào thẻ thống kê `LedgerStat` không làm ẩn mất ứng viên `≥ 90đ` hoặc ứng viên đang phỏng vấn/trúng tuyển; bọc `try/catch` chịu lỗi mạng tạm thời trong `waitForUploads` (`JobHeader.tsx`); đồng bộ nhãn `user.google_link` / `user.google_auto_link` trên `/admin` và gợi ý OCR ảnh trên `/jobs/new`.
  2. **Sửa lỗi biên hàng đợi, giới hạn dung lượng & đọc model động ở Backend:** Cho vòng lặp `UPLOAD_MODE=inline` trong `candidate_routes.py` chạy đủ số lần retry tối đa để không bỏ sót bản ghi `queued` chứa `BYTEA` trong bảng `upload_jobs`; xử lý an toàn trường hợp vị trí bị xóa (`ON DELETE CASCADE`) khi worker đang chấm CV dở trong `queue.py`; giới hạn dung lượng file JD upload ở `create_job_from_file` (`400` nếu rỗng, `413` nếu vượt `UPLOAD_MAX_BYTES`); chuyển sang `extractor.get_model()` đọc động `OPENAI_MODEL`; bật `allow_credentials=True` và thêm `X-CSRF-Token` vào `CORSMiddleware`.
  3. **Khử N+1 HTTP requests trên Dashboard `/jobs`:** Bổ sung `storage.list_candidates_by_managed_jobs()` và endpoint `GET /api/candidates/by-job` (phân quyền `admin`/`recruiter`) gom toàn bộ ứng viên theo `job_id` trong 1 câu SQL duy nhất thay vì gọi lẻ `GET /api/jobs/{id}/candidates` cho từng vị trí.
  4. **Đồng bộ tài liệu & vệ sinh mã nguồn:** Cập nhật `ANALYSIS.md` (bảng `upload_jobs`, luồng HTTP 202, `safety.py`, `eval/`), cập nhật lệnh chạy Next.js `standalone` trong `README.md`, thêm `backend/eval/scores.json` vào `.gitignore`/`.dockerignore` và chuẩn hóa toàn bộ file CRLF sang LF (`chmod 644`).
- **Lý do:** Xử lý triệt để 11 điểm tồn đọng phát hiện qua đợt rà soát toàn bộ hệ thống.
- **Lưu ý / Rủi ro:** Hoàn toàn tương thích ngược với schema PostgreSQL hiện tại (không cần thêm migration mới); đã bổ sung 6 bài kiểm thử tự động mới bảo vệ toàn bộ các kịch bản biên vừa sửa.

---

## Phiên cập nhật: 2026-12-20 (Hoàn thiện kiểm tra định dạng hàng đợi, bảo mật đề phỏng vấn AI, đánh giá song ngữ & kiểm chứng toàn diện PostgreSQL/Frontend)

- **File thay đổi:** `Makefile`, `README.md`, `backend/app/document/parser.py`, `backend/app/job/queue.py`, `backend/app/candidate/interview.py`, `backend/eval/dataset.json`, `backend/eval/run_eval.py`, `backend/tests/test_upload_queue.py`, `backend/tests/test_safety.py`, `backend/tests/test_eval_dataset.py`, `frontend/src/components/jobs/JobHeader.tsx`
- **Nội dung sửa:** Sửa lệnh `make eval` / `make eval-live` dùng đường dẫn tương đối `./venv/bin/python` để không lỗi khi đường dẫn dự án chứa khoảng trắng và tiếng Việt; từ chối ngay file sai định dạng ở `queue.enqueue` (`status="failed"`, `content=NULL`) không đẩy file nhị phân không hỗ trợ vào DB/worker; bọc dữ liệu `cv`/`job`/`match` bằng `<untrusted_document>` và thêm `UNTRUSTED_NOTICE` cho luồng sinh đề phỏng vấn (`generate_interview_guide`); cập nhật tập đánh giá `dataset.json` song ngữ Việt–Anh kèm cờ `--mock-llm` và thống kê phân bố 4 mức ngưỡng `90/75/50`; bổ sung danh sách hiển thị trạng thái tiến độ từng file CV (`Đang chờ` / `Đang phân tích…` / `Hoàn tất` / `Lỗi`) trên giao diện `CvUpload`.
- **Lý do:** Đảm bảo khớp trọn vẹn mọi yêu cầu trong kế hoạch nâng cấp và kiểm chứng thực tế toàn bộ hệ thống trên PostgreSQL + Next.js.
- **Lưu ý / Rủi ro:** Đã kiểm chứng thực tế xanh **205/205 bài test `pytest`** trên PostgreSQL `cv_matcher_test`, `alembic upgrade head` (`0002_upload_jobs`), `make eval` / `--mock-llm`, `eslint` (0 lỗi), `tsc --noEmit` (0 lỗi) và `next build` standalone (12/12 routes).

---

## Phiên cập nhật: 2026-12-20 (README/LICENSE, tập đánh giá, chống prompt injection, upload bất đồng bộ)

### 1. README + LICENSE
- **File thay đổi:** `LICENSE` (mới, MIT – hanhCR7), `README.md`
- **Nội dung sửa:** Đồng bộ cây thư mục (`eval/`, `job/queue.py`, `matching/safety.py`, migration 0002), biến môi trường mới (`UPLOAD_*`, `SCORE_DIVERGENCE_THRESHOLD`), bảng API (202 + 2 endpoint trạng thái upload), mục bảo mật (prompt injection, lệch điểm), mục đánh giá `make eval`, ghi chú hàng đợi thay cho khuyến nghị Celery.
- **Lý do:** README từng nhắc MIT nhưng thiếu file giấy phép và lệch kiến trúc.
- **Lưu ý / Rủi ro:** Chỉ tài liệu.

### 2. Tập đánh giá CV–JD
- **File thay đổi:** `backend/eval/{__init__,dataset.json,run_eval.py}` (mới), `backend/tests/test_eval_dataset.py` (mới), `backend/app/matching/embeddings.py`, `Makefile`, `backend/docker/Dockerfile`
- **Nội dung sửa:** 30 cặp CV–JD có nhãn (fit/maybe/nofit); script tính Spearman/AUC/accuracy, quét trọng số Embedding 0–100%, tìm ngưỡng fit/maybe tối ưu, quét ngưỡng cosine kỹ năng (live). `embeddings.SKILL_MATCH_THRESHOLD` + tham số `threshold` (mặc định vẫn 0.62). Lệnh `make eval` / `make eval-live`.
- **Lý do:** Có dữ liệu để kiểm chứng ngưỡng và trọng số thay vì giá trị kinh nghiệm.
- **Lưu ý / Rủi ro:** Dữ liệu tổng hợp, 30 mẫu → chỉ mang tính định hướng; chưa chạy `--live` (cần OpenAI key). Chế độ offline chỉ đo khớp kỹ năng chính xác.

### 3. Chống prompt injection + cảnh báo lệch điểm
- **File thay đổi:** `backend/app/matching/safety.py` (mới), `backend/app/matching/matcher.py`, `backend/app/document/extractor.py`, `backend/app/core/models.py`, `backend/tests/test_safety.py` (mới), `frontend/src/lib/types.ts`, `frontend/src/components/jobs/CandidateCard.tsx`, `frontend/src/components/jobs/CandidateDetailPanel.tsx`
- **Nội dung sửa:** Bọc CV/JD trong `<untrusted_document>`, loại ký tự ẩn, thêm chỉ dẫn hệ thống chống làm theo lệnh trong tài liệu; `detect_injection` (heuristic EN/VI); `divergence_warning` (|Embedding−LLM| ≥ 35, cấu hình `SCORE_DIVERGENCE_THRESHOLD`, bỏ qua khi không có model embedding); `MatchResult.warnings` (JSONB, không cần migration); badge "⚠ Cần kiểm tra" và khối cảnh báo ở chi tiết ứng viên.
- **Lý do:** Ứng viên có thể chèn lệnh để thao túng điểm; cần tín hiệu khi hai nguồn điểm mâu thuẫn.
- **Lưu ý / Rủi ro:** Heuristic có thể bỏ sót/báo nhầm (hồ sơ vẫn được chấm, chỉ gắn cảnh báo). Prompt của extractor/matcher dài hơn một chút (tốn thêm token không đáng kể).

### 4. Upload CV bất đồng bộ
- **File thay đổi:** `backend/app/job/queue.py` (mới), `backend/migrations/versions/0002_upload_jobs.py` (mới), `backend/app/job/storage.py` (DDL `upload_jobs`), `backend/app/api/candidate_routes.py`, `backend/app/main.py`, `backend/app/core/models.py` (`UploadJobOut`, `UploadResponse.uploads`), `backend/.env.example`, `backend/tests/conftest.py`, `backend/tests/test_upload_queue.py` (mới), `frontend/src/lib/{jobs,types}.ts`, `frontend/src/components/jobs/JobHeader.tsx`
- **Nội dung sửa:** `POST /api/jobs/{id}/candidates` lưu file vào bảng `upload_jobs` và trả 202; worker nền (`UPLOAD_WORKERS`) nhận việc bằng `FOR UPDATE SKIP LOCKED`, retry lỗi tạm thời (`UPLOAD_MAX_ATTEMPTS`), lỗi nội dung fail ngay, tự đưa việc treo về hàng đợi, dọn bản ghi cũ; thêm `GET /api/jobs/{id}/uploads`, `GET /api/uploads/{id}` (phân quyền chủ file/chủ job/admin). `UPLOAD_MODE=inline` giữ hành vi đồng bộ cũ (test dùng chế độ này). Frontend polling tiến độ rồi nạp ứng viên mới.
- **Lý do:** Tránh timeout HTTP khi nộp nhiều CV; xử lý bền vững qua restart, không cần thêm Redis.
- **Lưu ý / Rủi ro:** **Đổi hợp đồng API** (mặc định 200 → 202, kết quả nằm trong `uploads`). Cần chạy `alembic upgrade head` (hoặc khởi động backend vì `init_db` tạo bảng). File CV nằm tạm trong DB (xóa sau khi xong). Mỗi tiến trình uvicorn có `UPLOAD_WORKERS` luồng → coi chừng rate limit OpenAI. **Chưa chạy được các test cần PostgreSQL** và `tsc`/build frontend trong môi trường này (không có Postgres/Node); các test không cần DB (safety, eval, matcher, extractor, embeddings) đã pass.

---

## Phiên cập nhật: 2026-12-18 (Thêm GitHub Actions CI)

- **File thay đổi:** `.github/workflows/ci.yml` (mới)
- **Nội dung sửa:** Hai job: `backend` (Postgres 16 service, PyTorch CPU, `pytest` với `TEST_DATABASE_URL` trỏ `cv_matcher_test`) và `frontend` (`npm ci`, lint, `tsc --noEmit`, build). Chạy khi push main/master và mọi pull request.
- **Lý do:** Tự động kiểm tra trước khi merge.
- **Lưu ý / Rủi ro:** Chưa chạy thử trên GitHub thật (chỉ kiểm tra YAML hợp lệ). Lần chạy đầu có thể chậm do tải `sentence-transformers`. Nhánh mặc định cần là `main` hoặc `master`.

---

## Phiên cập nhật: 2026-12-18 (Rà soát README)

- **File thay đổi:** `README.md`
- **Nội dung sửa:** Đối chiếu README với code thực tế (33 route, `.env.example`, `docker-compose.yml`): bảng API khớp. Bổ sung thư mục `backups/` vào cây thư mục, bước truy cập sau `docker compose up`, các biến môi trường còn thiếu (`DB_POOL_*`, `ACCESS_TOKEN_MINUTES`, `ADMIN_EMAIL`, `COOKIE_SECURE`, `APP_BASE_URL`, `RESEND_API_KEY`, `SMTP_*`, `REQUIRE_*`), và bước `alembic upgrade head` + `DATABASE_URL`/`COOKIE_SECURE` trong phần Production.
- **Lý do:** Tài liệu phản ánh đúng cấu hình sau khi chuyển sang PostgreSQL và cấu trúc phân gói mới.
- **Lưu ý / Rủi ro:** Chỉ sửa tài liệu, không ảnh hưởng code.

---

## Phiên cập nhật: 2026-12-18 (Dọn comment cũ & xác minh chạy thật Full Docker Compose)

- **File thay đổi:** `backend/app/document/extractor.py`, `backend/app/matching/matcher.py`, `backend/tests/conftest.py`
- **Nội dung sửa:** Sửa docstring/comment còn nhắc Gemini sang OpenAI cho đúng thực tế. Không đổi logic.
- **Lý do:** Xóa nợ kỹ thuật ghi ở `ANALYSIS.md` mục 4.3; đồng thời kiểm chứng cấu trúc mới chạy được trên Docker thật.
- **Lưu ý / Rủi ro:** Đã `docker compose build` và `up -d` thành công: backend (`backend/docker/Dockerfile`) healthy, frontend standalone trả `200` tại `/login`, `/api/health` qua proxy cổng 3000 báo `database_available` và `embedding_model_available` đều `true`. Container đang chạy; dừng bằng `make docker-down`.

---

## Phiên cập nhật: 2026-12-18 (Chuẩn hóa cấu trúc phân gói Domain-Driven cho `backend/` theo kiến trúc `app/{api,auth,candidate,core,document,job,matching}` & `backend/docker/`)

- **File thay đổi:** `docker-compose.yml`, `README.md`, `ANALYSIS.md`, `backend/docker/Dockerfile` (chuyển từ `backend/Dockerfile`), `backend/docker/entrypoint.sh` (chuyển từ `backend/docker-entrypoint.sh`), `backend/app/main.py`, `backend/app/api/{__init__.py,auth_routes.py,admin_routes.py,job_routes.py,candidate_routes.py}`, `backend/app/auth/{__init__.py,security.py,otp_store.py,user_store.py}`, `backend/app/candidate/{__init__.py,exporter.py,interview.py}`, `backend/app/core/{__init__.py,audit.py,db.py,mailer.py,models.py,permissions.py}`, `backend/app/document/{__init__.py,extractor.py,ocr.py,parser.py}`, `backend/app/job/{__init__.py,storage.py}`, `backend/app/matching/{__init__.py,embeddings.py,matcher.py}`, `backend/migrations/env.py`, `backend/scripts/migrate_sqlite_to_postgres.py`, `backend/tests/conftest.py` và toàn bộ 18 tệp `backend/tests/test_*.py`
- **Nội dung sửa:** Tổ chức lại toàn bộ thư mục `backend/` theo kiến trúc phân gói domain rõ ràng: chuyển `Dockerfile` và `entrypoint.sh` vào `backend/docker/` (cập nhật `dockerfile: docker/Dockerfile` trong `docker-compose.yml`); gom 20 module phẳng trước đây trong `backend/app/` vào 7 sub-package chuyên biệt (`api/`, `auth/`, `candidate/`, `core/`, `document/`, `job/`, `matching/`), chỉ giữ lại `main.py` làm entry point duy nhất ở gốc `backend/app/`; gỡ sự phụ thuộc vòng từ `audit.py`, `otp_store.py`, `user_store.py` sang `storage.py` bằng cách kết nối trực tiếp qua `app.core.db.get_conn()`; cập nhật đồng bộ toàn bộ đường dẫn import trong `app/`, `migrations/`, `scripts/` và 19 tệp kiểm thử `pytest`.
- **Lý do:** Đưa `backend/` về chuẩn kiến trúc FastAPI phân tách rõ giữa HTTP Routes (`api/`), Xác thực (`auth/`), Hạ tầng lõi (`core/`) và các miền nghiệp vụ (`document/`, `matching/`, `job/`, `candidate/`) cùng thư mục đóng gói riêng `backend/docker/`.
- **Lưu ý / Rủi ro:** Entry point khởi chạy Uvicorn vẫn giữ nguyên là `app.main:app` nên `Makefile` (`make dev`, `make backend`, `make test`, `make migrate`) và Docker Compose hoạt động nguyên vẹn; đã kiểm chứng xanh 160/160 bài test `pytest`.

---

## Phiên cập nhật: 2026-12-18 (Tái cấu trúc & chuẩn hóa toàn bộ cây thư mục, tách Route/Component, tối ưu Docker Standalone & đồng bộ tài liệu)

- **File thay đổi:** `.gitignore`, `.vscode/settings.json`, `Makefile`, `docker-compose.yml`, `README.md`, `ANALYSIS.md`, `backend/requirements.txt`, `backend/docker-entrypoint.sh`, `backend/app/main.py`, `backend/app/job_routes.py` (tạo mới), `backend/app/candidate_routes.py` (tạo mới), `backend/tests/test_api.py`, `frontend/` (đổi tên từ `frontend-next/`), `frontend/.gitignore`, `frontend/package.json`, `frontend/package-lock.json`, `frontend/next.config.ts`, `frontend/Dockerfile`, `frontend/README.md`, `frontend/public/.gitkeep` (tạo mới, xóa 5 file SVG mẫu), `frontend/src/app/login/page.tsx`, `frontend/src/components/auth/AuthStepViews.tsx` (tạo mới), `frontend/src/components/jobs/CandidateCard.tsx`, `frontend/src/components/jobs/CandidateDrawers.tsx` (tạo mới), `frontend/src/components/jobs/CandidateDetailPanel.tsx` (tạo mới), `frontend/src/app/(app)/jobs/[id]/page.tsx`, `frontend/src/components/jobs/JobHeader.tsx` (tạo mới), `frontend/src/components/jobs/CandidateBatchPanels.tsx` (tạo mới), `frontend/src/app/(app)/jobs/page.tsx`, `frontend/src/components/jobs/JobsDashboardBento.tsx` (tạo mới), `frontend/src/components/jobs/JobListingViews.tsx` (tạo mới)
- **Nội dung sửa:**
  1. **Dọn dẹp cấu hình & file rác:** Mở rộng `.gitignore` chuẩn hóa cho Python/Pytest/Backup/Env (`!.env.example`); gỡ thư viện thừa `google-genai` khỏi `backend/requirements.txt`; chuyển 2 file SQLite cũ (`cv_matcher.db`, `cv_matcher.db.pre_pg_backup`) sang `backups/legacy-sqlite/` và cập nhật biến `SQLITE_DB` trong `Makefile`; xóa 5 SVG mẫu mặc định của `create-next-app`; chuẩn hóa quyền file (`chmod 644` cho doc/config, `755` cho `docker-entrypoint.sh`) và cấu hình interpreter/pytest trong `.vscode/settings.json`.
  2. **Tách router Backend & tối ưu Docker:** Tách 12 API Jobs & Candidates khỏi `backend/app/main.py` (giảm từ 419 xuống 81 dòng) sang `job_routes.py` và `candidate_routes.py` (giữ re-export tương thích ngược); bật `output: "standalone"` trong `frontend/next.config.ts` và cập nhật `frontend/Dockerfile` chạy bằng non-root user `nextjs` không cần copy nguyên `node_modules`.
  3. **Chuẩn hóa thư mục `frontend/` & chia nhỏ Component lớn:** Đổi tên `frontend-next/` thành `frontend/` đồng bộ trên toàn dự án; tách 4 file giao diện lớn (`login/page.tsx`, `CandidateCard.tsx`, `jobs/[id]/page.tsx`, `jobs/page.tsx`) thành 7 module component con chuyên biệt trong `src/components/auth/` và `src/components/jobs/`.
  4. **Đồng bộ tài liệu:** Sửa lỗi vỡ khối Markdown trong `README.md`, cập nhật cây thư mục mới và đồng bộ toàn bộ `ANALYSIS.md` từ kiến trúc SQLite cũ sang PostgreSQL 16 + Connection Pool + Alembic + Trọng số linh hoạt + AI Interview Guide.
- **Lý do:** Đảm bảo cấu trúc Monorepo đối xứng (`backend/`, `frontend/`, `docker/`, `docs/`), loại bỏ các "God files" >1.000 dòng khó bảo trì, giảm kích thước Docker image giao diện và xóa bỏ sự lệch pha giữa tài liệu với mã nguồn thực tế.
- **Lưu ý / Rủi ro:** Đã kiểm chứng đầy đủ bằng ESLint (0 lỗi), `next build` standalone (12/12 routes) và bộ kiểm thử `pytest` (160/160 passed). Khi chạy lệnh thủ công cho giao diện, sử dụng đường dẫn mới `cd frontend` (hoặc dùng `make dev` / `make frontend` như cũ).

---

## Phiên cập nhật: 2026-12-18 (Bổ sung `Makefile` điều khiển nhanh quy trình PostgreSQL, Dev, Test & Docker Compose)

- **File thay đổi:** `Makefile` (tạo mới), `.gitignore`
- **Nội dung sửa:** Tạo `Makefile` ở thư mục gốc gom toàn bộ thao tác vận hành vào các lệnh ngắn gọn: phát triển cục bộ (`make dev`, `make backend`, `make frontend`, `make install`), quản trị PostgreSQL & Alembic (`make db-up`, `make db-down`, `make db-psql`, `make db-backup`, `make migrate`, `make migrate-down`, `make migrate-new`, `make import-sqlite`), kiểm thử (`make test`, `make lint`) và chạy Full Docker Compose (`make docker-up`, `make docker-down`, `make docker-logs`, `make docker-ps`); bổ sung `backups/` vào `.gitignore`.
- **Lý do:** Giúp khởi chạy đồng thời cả PostgreSQL Docker + FastAPI + Next.js, chạy migration, sao lưu DB hoặc chạy test chỉ bằng một lệnh `make` duy nhất thay vì phải gõ nhiều lệnh dài ở từng thư mục.
- **Lưu ý / Rủi ro:** Không ảnh hưởng tới logic ứng dụng; sử dụng đường dẫn tương đối trong `Makefile` nên hoạt động ổn định cả khi đường dẫn thư mục dự án chứa khoảng trắng và dấu tiếng Việt.

---

## Phiên cập nhật: 2026-12-18 (Chuyển đổi Cơ sở dữ liệu từ SQLite sang PostgreSQL 16 + Đóng gói Full Docker Compose & Khử N+1 Query)

- **File thay đổi:** `docker-compose.yml` (tạo mới), `docker/postgres/init-multiple-dbs.sql` (tạo mới), `backend/Dockerfile` (tạo mới), `backend/.dockerignore` (tạo mới), `backend/docker-entrypoint.sh` (tạo mới), `frontend-next/Dockerfile` (tạo mới), `frontend-next/.dockerignore` (tạo mới), `backend/alembic.ini` (tạo mới), `backend/migrations/env.py` (tạo mới), `backend/migrations/script.py.mako` (tạo mới), `backend/migrations/versions/0001_initial_postgresql_schema.py` (tạo mới), `backend/scripts/__init__.py` (tạo mới), `backend/scripts/migrate_sqlite_to_postgres.py` (tạo mới), `backend/app/db.py` (tạo mới), `backend/app/storage.py`, `backend/app/user_store.py`, `backend/app/otp_store.py`, `backend/app/audit.py`, `backend/app/main.py`, `backend/requirements.txt`, `backend/.env.example`, `.gitignore`, `backend/tests/conftest.py`, `backend/tests/test_api.py`, `backend/tests/test_storage.py`, `backend/tests/test_otp_login.py`, `backend/tests/test_interview_guide.py`, `backend/tests/test_scoring_weights.py`, `backend/tests/test_postgres_migration.py` (tạo mới), `README.md`
- **Nội dung sửa:** Thay toàn bộ tầng SQLite bằng PostgreSQL 16 qua `psycopg` v3 + `ConnectionPool` (`backend/app/db.py`) gắn với vòng đời `lifespan` của FastAPI và kiểm tra kết nối thật tại `GET /api/health`; chuẩn hóa schema sang `JSONB`, `TIMESTAMPTZ`, `BOOLEAN`, `ON DELETE CASCADE` cùng hệ thống chỉ mục và Alembic migration (`0001_initial_pg`); thay các khóa `BEGIN IMMEDIATE` / `INSERT OR REPLACE` của SQLite bằng `SELECT ... FOR UPDATE`, `pg_advisory_xact_lock` và `ON CONFLICT DO UPDATE`; khử triệt để N+1 write query ở `update_job_weights` (gom bằng `UPDATE ... FROM UNNEST(...)`) và `auto_triage_candidates` (1 câu `UPDATE` trực tiếp trên `JSONB`), gộp `RETURNING *` ở toàn bộ thao tác ghi và tối ưu `list_jobs` bằng `LEFT JOIN` gom nhóm có index; viết script `migrate_sqlite_to_postgres.py` chuyển nguyên vẹn 100% dữ liệu từ `cv_matcher.db` sang Postgres; đóng gói trọn bộ Docker Compose (`db`, `backend`, `frontend`) và nâng cấp toàn bộ 160 bài test `pytest` chạy độc lập trên database `cv_matcher_test`.
- **Lý do:** Đưa hệ thống lên kiến trúc cơ sở dữ liệu client-server chịu tải đồng thời cao, loại bỏ nghẽn khóa ghi toàn file của SQLite và độ trễ N+1 network round-trips, đồng thời hỗ trợ triển khai linh hoạt cả chế độ Dev lẫn Full Docker.
- **Lưu ý / Rủi ro:** Container `cvmatcher-db` mặc định ánh xạ ra cổng `5433` trên máy host (`localhost:5433`) để không xung đột với dịch vụ PostgreSQL có sẵn ở cổng `5432` (trong mạng Docker nội bộ `backend` vẫn gọi `db:5432`); file SQLite cũ đã được giữ nguyên và sao lưu thêm tại `backend/cv_matcher.db.pre_pg_backup` để có thể đối chiếu bất cứ lúc nào.

---

## Phiên cập nhật: 2026-12-17 (Tinh chỉnh văn phong AI sinh câu hỏi phỏng vấn tự nhiên & thân thiện hơn)

- **File thay đổi:** `backend/app/interview.py`, `backend/tests/test_interview_guide.py`
- **Nội dung sửa:** Thiết kế lại `INTERVIEW_SYSTEM_PROMPT` và nhãn ngữ cảnh `payload` trong `generate_interview_guide()` theo phong cách trò chuyện phỏng vấn thực tế (xưng *"mình"* – gọi *"bạn"*, không tự đoán giới tính *"anh/chị"*, mở đầu gợi mở nhẹ nhàng, cấm lộ thuật ngữ nội bộ như *"phần đối sánh / khoảng cần kiểm chứng"* vào lời hỏi ứng viên, giới hạn 1–2 câu gọn và chuyển danh sách ý kiểm tra chi tiết sang `expected_signals`, kèm ví dụ đối chiếu *Không đạt vs. Đạt chuẩn*).
- **Lý do:** Khắc phục hiện tượng câu hỏi AI sinh ra mang giọng tra khảo cứng nhắc, nhồi nhiều câu mệnh lệnh và để lọt ngôn ngữ báo cáo đối sánh nội bộ vào câu nói trực tiếp với ứng viên.
- **Lưu ý / Rủi ro:** Không thay đổi schema JSON hay API; với các hồ sơ đã tạo bộ câu hỏi từ trước, Nhà tuyển dụng chỉ cần bấm nút **`Tạo lại`** trên thẻ ứng viên để nhận bộ câu hỏi theo văn phong mới.

---

## Phiên cập nhật: 2026-12-17 (Tính năng 5 — Tùy chỉnh trọng số chấm điểm Kỹ năng vs. Kinh nghiệm AI theo từng vị trí)

- **File thay đổi:** `backend/app/matcher.py`, `backend/app/models.py`, `backend/app/storage.py`, `backend/app/exporter.py`, `backend/app/main.py`, `backend/tests/test_scoring_weights.py` (tạo mới), `frontend-next/src/lib/types.ts`, `frontend-next/src/lib/jobs.ts`, `frontend-next/src/app/(app)/jobs/[id]/page.tsx`, `frontend-next/src/components/jobs/CandidateCard.tsx`, `frontend-next/src/components/jobs/CandidateCompareModal.tsx`, `frontend-next/src/app/admin/audit/page.tsx`, `frontend-next/src/app/admin/page.tsx`, `README.md`
- **Nội dung sửa:** Bổ sung cột `embedding_weight` (0–100%, mặc định 40%) kèm tự động migrate vào bảng `jobs`; thêm hàm `compute_final_score` & `recompute_match_score` trong `matcher.py`, hàm cập nhật hàng loạt `update_job_weights` trong `storage.py`, endpoint `PATCH /api/jobs/{job_id}/weights` kèm Audit Log `job.weights_change`, tiêu đề cột CSV động theo trọng số vị trí, và khung **Tỷ lệ chấm** trên trang `/jobs/[id]` (gồm thanh gạt `0%–100%`, 3 nút preset *70/30 · 40/60 · 20/80*, xem trước thứ hạng trực tiếp 0ms và đồng bộ nhãn trọng số trên Thẻ ứng viên / Bảng so sánh).
- **Lý do:** Cho phép Nhà tuyển dụng tùy chỉnh độ ưu tiên giữa *Khớp kỹ năng & từ khóa JD* và *Đánh giá kinh nghiệm thực tế bởi AI* tùy theo đặc thù từng vị trí (Fresher vs. Senior) và xếp hạng lại ngay lập tức mà không tốn chi phí gọi lại OpenAI.
- **Lưu ý / Rủi ro:** Chỉ Chủ vị trí và Admin được phép thay đổi trọng số; các vị trí cũ tự động giữ nguyên mức mặc định `40% / 60%` nên hoàn toàn tương thích ngược với dữ liệu đã có.

---

## Phiên cập nhật: 2026-12-17 (Kiểm thử toàn diện & bổ sung Audit Log cho Tính năng 4)

- **File thay đổi:** `backend/app/main.py`, `backend/tests/test_interview_guide.py`, `frontend-next/src/components/jobs/CandidateCard.tsx`, `frontend-next/src/app/admin/audit/page.tsx`, `frontend-next/src/app/admin/page.tsx`
- **Nội dung sửa:** Ghi nhận sự kiện `candidate.interview_guide` vào bảng `audit_logs` khi HR/Admin tạo mới hoặc tạo lại bộ câu hỏi phỏng vấn; bổ sung nhãn hiển thị trên trang Quản trị (`/admin` & `/admin/audit`); phân tách tông màu nút `Câu hỏi PV (N)` sang xanh lá `positive` khi đã có đề lưu sẵn; mở rộng `test_interview_guide.py` lên 6 kịch bản kiểm thử chuyên sâu (404, 502 bảo toàn đề cũ, giới hạn tối đa 8 câu hỏi, phân quyền RBAC/ẩn với ứng viên, tự động migrate SQLite cũ).
- **Lý do:** Đảm bảo truy vết đầy đủ thao tác sinh đề phỏng vấn trong Nhật ký hoạt động và xác minh toàn diện độ an toàn dữ liệu, bảo mật CSRF/RBAC của Tính năng 4.
- **Lưu ý / Rủi ro:** Không làm thay đổi hợp đồng dữ liệu API hiện hữu; khi LLM gặp lỗi (`502`), bộ câu hỏi đã lưu trước đó trong DB được giữ nguyên không bị mất.

---

## Phiên cập nhật: 2026-12-17 (Tính năng 4 — AI sinh câu hỏi phỏng vấn cá nhân hóa cho từng ứng viên)

- **File thay đổi:** `backend/app/interview.py` (tạo mới), `backend/app/models.py`, `backend/app/storage.py`, `backend/app/main.py`, `backend/tests/test_interview_guide.py` (tạo mới), `frontend-next/src/lib/types.ts`, `frontend-next/src/lib/jobs.ts`, `frontend-next/src/components/jobs/CandidateCard.tsx`, `README.md`
- **Nội dung sửa:** Bổ sung schema `InterviewQuestionItem` & `InterviewGuide` trong `models.py`, cột `interview_guide_json` kèm tự động migrate trong `storage.py`, module `interview.generate_interview_guide()` gọi OpenAI sinh 5–6 câu hỏi phỏng vấn bám sát dự án thực tế/kỹ năng thiếu/điểm lưu ý của ứng viên, endpoint `POST /api/candidates/{candidate_id}/interview-guide` lưu cache DB + ghi Audit Log, và nút/ngăn mở rộng `Câu hỏi PV` (hỗ trợ `Sao chép` toàn bộ đề & `Tạo lại`, dùng SVG sạch không emoji) trên `CandidateCard.tsx`.
- **Lý do:** Giúp Nhà tuyển dụng có ngay bộ đề phỏng vấn chuyên sâu và tiêu chí đánh giá câu trả lời riêng cho từng ứng viên chỉ với 1 cú nhấp mà không tốn token tạo lại ở các lần mở xem sau.
- **Lưu ý / Rủi ro:** Chỉ Chủ vị trí (`recruiter` sở hữu JD) và `admin` được phép tạo hoặc xem bộ câu hỏi; endpoint `GET /api/jobs/{job_id}/candidates` tự động lọc `interview_guide = None` đối với tài khoản Ứng viên (`viewer`) để bảo mật tuyệt đối đề phỏng vấn nội bộ.

---

## Phiên cập nhật: 2026-12-16 (Nâng cấp toàn diện Dashboard Tuyển dụng `/jobs` & Dashboard Quản trị `/admin` theo ngôn ngữ Antigravity Editorial Bento)

- **File thay đổi:** `frontend-next/src/app/tokens.css`, `frontend-next/src/app/globals.css`, `frontend-next/src/app/(app)/layout.tsx`, `frontend-next/src/app/(app)/jobs/page.tsx`, `frontend-next/src/app/admin/layout.tsx`, `frontend-next/src/app/admin/page.tsx`, `frontend-next/src/app/admin/jobs/page.tsx`, `frontend-next/src/app/admin/users/page.tsx`, `frontend-next/src/app/admin/audit/page.tsx`
- **Nội dung sửa:** Bổ sung hệ bóng nổi trọng lượng nhẹ (`--shadow-float`, `--shadow-float-hover`), ánh sáng nền khuếch tán hai chế độ Sáng/Tối và lớp xếp chồng trục Z 3D (`.bento-float`, `.spatial-stack-*`) trong `tokens.css` & `globals.css`; thêm thanh điều hướng đáy kính mờ (**Mobile Bottom Glass Tabbar**) cho cả `AppLayout` và `AdminLayout`; thiết kế lại `JobsPage` thành **Bàn điều hành tuyển dụng** gồm khối Bento Phễu chuyển đổi 5 trạng thái có lọc tương tác, Hàng đợi ưu tiên xếp lớp 3D, Thẻ vị trí thông minh (`SmartJobCard` hiển thị điểm đỉnh AI, mini-pipeline, kỹ năng thiếu nhiều nhất), chế độ chuyển đổi **Thẻ không gian ⇄ Bảng sổ cái kèm Ngăn xem nhanh Top 3 ứng viên (`LedgerSplitView`)** và **Radar kỹ năng bắt buộc khan hiếm toàn cục**; đồng bộ `AdminOverviewPage` với cơ cấu 3 vai trò RBAC, hàng đợi duyệt quyền Nhà tuyển dụng, luồng nhật ký Audit thời gian thực và thay hộp thoại `confirm()` mặc định trên `AdminJobsPage` bằng xác nhận xóa inline an toàn.
- **Lý do:** Biến trang danh sách vị trí và trang quản trị từ các lưới/bảng tĩnh rời rạc thành trung tâm điều hành trực quan cho HR và Admin, đồng bộ hoàn toàn với ngôn ngữ *Editorial Desk* của trang `/jobs/[id]`, phục vụ tốt cả 3 vai trò (`admin`, `recruiter`, `viewer`) trên cả Desktop lẫn Mobile.
- **Lưu ý / Rủi ro:** Chỉ thay đổi tầng giao diện `frontend-next/`; giữ nguyên 100% Backend API, cơ chế phân quyền RBAC (ứng viên `viewer` chỉ thấy giao diện danh sách ứng tuyển sạch gọn, không gọi hay lộ số liệu nội bộ của HR) và toàn bộ thuộc tính `data-testid` (`jobs-page`, `job-grid`, `admin-page`, `admin-users-page`, `admin-jobs-page`, `admin-audit-page`).

---

## Phiên cập nhật: 2026-12-16 (Tạo sơ đồ Activity Swimlane quy trình tuyển dụng & sàng lọc CV-JD)

- **File thay đổi:** `docs/cv-jd-matching/srs/cv-jd-matching-end-to-end-screening-swimlane.puml` (tạo mới), `docs/cv-jd-matching/srs/cv-jd-matching-end-to-end-screening-swimlane.svg` (tạo mới), `docs/cv-jd-matching/srs/cv-jd-matching-end-to-end-screening-swimlane.png` (tạo mới), `docs/cv-jd-matching/srs/cv-jd-matching-flows.md` (tạo mới), `docs/_shared/activity.log` (tạo mới)
- **Nội dung sửa:** Xây dựng sơ đồ Activity Swimlane chuẩn PlantUML gồm 4 làn vai trò cố định (*Nhà tuyển dụng*, *Hệ thống CV-JD Matcher*, *Dịch vụ AI và Email*, *Ứng viên*), 1 vòng lặp kiểm tra JD và 5 nhánh quyết định cho toàn bộ quy trình từ tạo JD, nộp CV, chấm điểm đối chiếu AI, sàng lọc nhanh, phỏng vấn tới thông báo kết quả; nhúng sơ đồ vào `cv-jd-matching-flows.md` và ghi nhật ký `activity.log`.
- **Lý do:** Mô hình hóa trực quan luồng nghiệp vụ đa vai trò của hệ thống theo yêu cầu `/activity-swimlane`.
- **Lưu ý / Rủi ro:** Chỉ bổ sung tài liệu nghiệp vụ trong `docs/`, không tác động tới mã nguồn backend hay frontend.

---

## Phiên cập nhật: 2026-12-16 (Sửa lỗi lệch trục căn giữa khung tải file `DropZone`)

- **File thay đổi:** `frontend-next/src/components/jobs/DropZone.tsx`
- **Nội dung sửa:** Tách riêng class căn chỉnh flex ở `DropZone` cho hai chế độ `compact` (`items-start text-left`) và mặc định (`flex-col items-center text-center`), loại bỏ xung đột CSS `items-start` ghi đè `items-center` trong Tailwind v4; bổ sung `w-full max-w-lg` và `text-balance` cho dòng mô tả ở chế độ mặc định.
- **Lý do:** Khắc phục lỗi tiêu đề *"Kéo & thả file JD vào đây"* và dòng mô tả trên trang `/jobs/new` bị lệch sang trái so với biểu tượng tải lên và nút *"Chọn file JD"*, đồng thời tránh rớt lẻ chữ *"JD."* xuống dòng cuối.
- **Lưu ý / Rủi ro:** Không ảnh hưởng chế độ `compact` đang dùng ở khung tải CV trên trang `/jobs/[id]` và giữ nguyên toàn bộ logic kéo-thả/chọn tệp.

---

## Phiên cập nhật: 2026-12-15 (Thiết kế lại bộ Design Tokens, thành phần dùng chung và màn mẫu `/jobs/[id]`)

- **File thay đổi:** `frontend-next/src/app/tokens.css` (tạo mới), `frontend-next/src/app/globals.css`, `frontend-next/src/app/layout.tsx`, `frontend-next/src/app/(app)/layout.tsx`, `frontend-next/src/app/(app)/jobs/[id]/page.tsx`, `frontend-next/src/components/Brand.tsx`, `frontend-next/src/components/ThemeToggle.tsx`, `frontend-next/src/components/UserBox.tsx`, `frontend-next/src/components/ui.tsx`, `frontend-next/src/components/jobs/bits.tsx`, `frontend-next/src/components/jobs/DropZone.tsx`, `frontend-next/src/components/jobs/CandidateCard.tsx`, `frontend-next/src/components/jobs/CandidateCompareModal.tsx`
- **Nội dung sửa:** Tách hệ biến màu sắc/bo góc/đổ bóng sang `tokens.css` (nền Giấy Sáng `#F7F6F2`, Mực Than `#181A1F`, Xám Đá `#5B6270`, màu nhấn Lam Hồ Sơ `#0B5CAB`, Đỏ Thiếu Hụt `#C81E3A`, Đồng Cân Nhắc `#B45309` cùng bảng đối ứng Dark Mode); chuyển font chữ từ `Inter`/`Outfit` sang `Be Vietnam Pro` và `IBM Plex Mono`; bỏ kính mờ tràn lan trên thẻ tĩnh (chỉ giữ `.overlay-glass` ở thanh lọc sticky, thanh nổi so sánh, topbar mobile và hộp thoại); bổ sung **Ống kính kỹ năng bắt buộc của JD** trên `JobDetailPage` và chuyển `CandidateCard` sang bố cục **Dải Hồ Sơ Quét Nhanh 4 cột** kèm thanh vạch tỷ lệ đáp ứng và ưu tiên hiển thị kỹ năng bắt buộc còn thiếu.
- **Lý do:** Giúp nhà tuyển dụng Việt Nam quét nhanh danh sách ứng viên, nhận diện tức thì lỗ hổng kỹ năng của từng hồ sơ so với JD, loại bỏ các chi tiết giao diện AI mặc định (màu xanh lục làm màu nhấn, chữ gradient, nhãn IN HOA giãn chữ, thẻ cao giống hệt nhau xếp dọc).
- **Lưu ý / Rủi ro:** Chỉ thay đổi tầng trình bày HTML/CSS/JSX và state lọc giao diện phía client; giữ nguyên 100% API, `src/lib/*`, backend và toàn bộ thuộc tính `data-testid`. Các màn hình còn lại (`/login`, `/jobs`, `/jobs/new`, `/account`, `/admin/*`) đang chờ người dùng duyệt màn mẫu trước khi đồng bộ bố cục chi tiết.

---

## Phiên cập nhật: 2026-12-14 (Cập nhật tài liệu phân tích hệ thống `ANALYSIS.md`)

- **File thay đổi:** `ANALYSIS.md`
- **Nội dung sửa:** Viết lại tài liệu theo mã nguồn hiện tại: bổ sung Pipeline tuyển dụng, Sàng lọc nhanh, Xuất CSV, so sánh ứng viên, ma trận phân quyền, lược đồ ERD SQLite, luồng đăng nhập OTP 2FA, sơ đồ trạng thái ứng viên, bảng module backend và mục nợ kỹ thuật; sửa các mô tả sai (frontend dùng Cookie HttpOnly + CSRF thay vì Bearer token; fallback embedding vẫn giữ trọng số 40/60 chứ không phải 100% LLM; PDF scan thực tế chưa OCR được).
- **Lý do:** Tài liệu cũ chưa phản ánh các tính năng mới và có một số điểm mô tả không khớp hành vi code.
- **Lưu ý / Rủi ro:** Chỉ thay đổi tài liệu, không ảnh hưởng mã nguồn. Mục 4.3 liệt kê nợ kỹ thuật cần xử lý (`google-genai` thừa, `print` debug trong `matcher.py`, cột thừa ở bảng `jobs`, `on_event` deprecated).

---

## Phiên cập nhật: 2026-12-14 (Sàng lọc nhanh hàng loạt 1-Click theo ngưỡng điểm AI)

- **File thay đổi:** `backend/app/models.py`, `backend/app/storage.py`, `backend/app/main.py`, `backend/tests/test_candidate_pipeline.py`, `frontend-next/src/lib/types.ts`, `frontend-next/src/lib/jobs.ts`, `frontend-next/src/app/(app)/jobs/[id]/page.tsx`, `frontend-next/src/app/admin/audit/page.tsx`, `README.md`
- **Nội dung sửa:** Thêm hàm `auto_triage_candidates` (giao dịch `BEGIN IMMEDIATE`) và API `POST /api/jobs/{job_id}/candidates/auto-triage` kèm ghi nhật ký `candidate.auto_triage`; bổ sung nút và bảng cấu hình `Sàng lọc nhanh` có xem trước số lượng hồ sơ bị tác động theo thời gian thực trên trang `/jobs/[id]`.
- **Lý do:** Giúp Nhà tuyển dụng phân loại hàng loạt hồ sơ mới nộp (mặc định `>= 75` điểm vào `Shortlist`, `< 50` điểm sang `Từ chối`) chỉ bằng 1 cú bấm mà vẫn giữ chuẩn *Human-in-the-loop* (HR chủ động xác nhận).
- **Lưu ý / Rủi ro:** Thao tác chỉ áp dụng cho các hồ sơ đang ở trạng thái `Mới nộp` (`new`), hoàn toàn không ghi đè các hồ sơ HR đã chủ động xử lý trước đó (`Shortlist`, `Mời phỏng vấn`, `Trúng tuyển`, `Từ chối`).

---

## Phiên cập nhật: 2026-12-14 (Xuất báo cáo xếp hạng ứng viên ra CSV chuẩn tiếng Việt cho Excel)

- **File thay đổi:** `backend/app/exporter.py` (tạo mới), `backend/app/main.py`, `backend/tests/test_csv_export.py` (tạo mới), `frontend-next/src/lib/jobs.ts`, `frontend-next/src/app/(app)/jobs/[id]/page.tsx`, `README.md`
- **Nội dung sửa:** Thêm bộ tạo CSV có UTF-8 BOM (`\uFEFF`) kèm chống CSV Formula Injection và bảo toàn số `0` đầu của số điện thoại (`build_candidates_csv`, `downloadCandidatesCsv`); bổ sung API `GET /api/jobs/{job_id}/candidates/export` (hỗ trợ lọc `?status=...`, chỉ dành cho Chủ vị trí / Admin) và nút `Xuất CSV` trên trang chi tiết vị trí `/jobs/[id]` (xuất theo danh sách đang lọc/sắp xếp trên giao diện).
- **Lý do:** Giúp Nhà tuyển dụng và Quản trị viên tải trực tiếp bảng xếp hạng 20 cột đầy đủ về mở trên Microsoft Excel / Google Sheets mà không bị lỗi font tiếng Việt hay lỗi công thức.
- **Lưu ý / Rủi ro:** Chỉ Chủ vị trí và Admin được phép xuất CSV (bao gồm cột ghi chú nội bộ HR); Ứng viên bị chặn `403` ở API và không thấy nút xuất trên giao diện.

---

## Phiên cập nhật: 2026-12-14 (Gỡ bỏ icon emoji trên giao diện tuyển dụng)

- **File thay đổi:** `frontend-next/src/lib/jobs.ts`, `frontend-next/src/app/(app)/jobs/[id]/page.tsx`, `frontend-next/src/components/jobs/CandidateCard.tsx`, `frontend-next/src/components/jobs/CandidateCompareModal.tsx`
- **Nội dung sửa:** Xóa bỏ các emoji và ký hiệu trang trí (`📅`, `📝`, `🔒`, `★`, `⚠`) khỏi nhãn trạng thái `CANDIDATE_STATUS_LABEL`, nút/hộp ghi chú HR, thông báo bảo mật hồ sơ và tiêu đề các mục trong thẻ ứng viên cùng bảng so sánh trực tiếp.
- **Lý do:** Giữ giao diện phẳng, sạch sẽ, đồng bộ với ngôn ngữ thiết kế typography hiện đại theo yêu cầu.
- **Lưu ý / Rủi ro:** Chỉ thay đổi chuỗi hiển thị trên UI, không ảnh hưởng tới giá trị `status` lưu trong cơ sở dữ liệu hay API.

---

## Phiên cập nhật: 2026-12-14 (Branch `openai-switch`)

### 1. Tóm tắt nhanh
Đợt nâng cấp này chuyển đổi toàn bộ nền tảng AI từ **Google Gemini sang OpenAI API** (cho trích xuất CV/JD, đánh giá độ phù hợp và OCR ảnh), đồng thời nâng cấp hệ thống thành ứng dụng đa người dùng hoàn chỉnh với **Xác thực & Phân quyền 3 vai trò (`admin`, `recruiter`, `viewer`)**, hỗ trợ **Cookie HttpOnly + CSRF, Google OAuth, OTP 2FA, Email (Resend HTTPS API / SMTP), Audit Log** và **Pipeline quản lý trạng thái ứng viên**. Giao diện tĩnh `frontend/index.html` cũ được thay thế hoàn toàn bằng ứng dụng **Next.js 16 + React 19 + Tailwind CSS v4** (`frontend-next/`) kèm bộ kiểm thử tự động mở rộng cho toàn bộ luồng mới.

---

### 2. Chi tiết theo file (Phân nhóm theo Module)

#### A. AI Engine, OCR & Chấm điểm (`backend/app/`)
| File | Hành động | Chi tiết thay đổi |
| :--- | :---: | :--- |
| `backend/app/extractor.py` | **Sửa** | Chuyển từ SDK `google-genai` (`GEMINI_API_KEY`) sang `openai.OpenAI` (`OPENAI_API_KEY`, `OPENAI_MODEL`); cập nhật `extract_job`, `extract_cv` và hàm gọi LLM theo chuẩn Chat Completions JSON. |
| `backend/app/ocr.py` | **Sửa** | Chuyển OCR sang OpenAI Vision (`image_url` base64 `detail: high`), giới hạn dung lượng 15MB và chỉ nhận định dạng `image/*` (từ chối trực tiếp PDF scan không có lớp text). |
| `backend/app/matcher.py` | **Sửa** | Cập nhật bước LLM đánh giá chuyên sâu sang OpenAI API; bổ sung giá trị mặc định `recommendation="Chưa phù hợp"` khi thiếu phản hồi LLM. |
| `backend/app/embeddings.py` | **Sửa** | Chuẩn hóa định dạng dòng/quyền file (giữ nguyên logic Sentence-Transformers local). |
| `backend/app/parser.py` | **Sửa** | Chuẩn hóa định dạng dòng/quyền file cho bộ đọc PDF/DOCX/TXT/Ảnh. |

#### B. Xác thực, Bảo mật, Phân quyền & Email (`backend/app/`)
| File | Hành động | Chi tiết thay đổi |
| :--- | :---: | :--- |
| `backend/app/security.py` | **Thêm** | Băm mật khẩu bằng `scrypt`, ký/xác thực JWT (`HS256` kèm `token_version`), quản lý Cookie phiên `HttpOnly` + Double-Submit CSRF token, chống brute-force (`login_throttle`) và băm HMAC cho OTP. |
| `backend/app/auth_routes.py` | **Thêm** | Cụm API `/api/auth/*`: thiết lập admin đầu tiên (`/setup`), đăng ký, đăng nhập mật khẩu, xác thực/gửi lại OTP 2FA, đăng nhập Google OAuth, xác minh email, quên/đặt lại/đổi mật khẩu, đăng xuất, và yêu cầu nâng quyền `recruiter`. |
| `backend/app/permissions.py` | **Thêm** | Dependency FastAPI kiểm tra người dùng hiện tại (qua Bearer token hoặc Cookie + CSRF), phân quyền vai trò (`admin`, `recruiter`, `viewer`) và quyền sở hữu trên từng Job / Candidate. |
| `backend/app/otp_store.py` | **Thêm** | Phát hành và kiểm tra mã OTP 6 chữ số một lần (hết hạn sau 10 phút, khóa giao dịch `BEGIN IMMEDIATE`, tối đa 5 lần nhập sai). |
| `backend/app/mailer.py` | **Thêm** | Gửi email xác minh tài khoản, đặt lại mật khẩu, mã OTP đăng nhập và thông báo kết quả/trạng thái ứng tuyển; hỗ trợ ưu tiên **Resend REST API (HTTPS 443)** và fallback **SMTP chuẩn**. |
| `backend/app/admin_routes.py` | **Thêm** | Cụm API quản trị `/api/users` (danh sách, tạo mới, khóa/mở khóa, đổi vai trò, duyệt/từ chối yêu cầu `recruiter`, bảo vệ admin cuối cùng) và `/api/audit-logs`. |
| `backend/app/audit.py` | **Thêm** | Ghi và truy vấn nhật ký hoạt động quản trị, phân quyền, xóa Job và chuyển trạng thái ứng viên. |
| `backend/app/main.py` | **Sửa** | Tích hợp `auth_router`, `users_router`, `audit_router`; siết cấu hình CORS không dùng wildcard `*`; áp phân quyền & `owner_id` cho các API `/api/jobs` và `/api/candidates`; thêm `PATCH /api/candidates/{candidate_id}` để cập nhật pipeline tuyển dụng, ghi chú HR (ẩn với ứng viên) và gửi email thông báo. |

#### C. Cơ sở dữ liệu & Schema (`backend/app/`)
| File | Hành động | Chi tiết thay đổi |
| :--- | :---: | :--- |
| `backend/app/storage.py` | **Sửa** | Mở rộng schema SQLite với các bảng `users`, `audit_logs`, `email_otps`; bổ sung cột `owner_id`, `status`, `recruiter_note` kèm cơ chế tự động migration cho bảng `jobs` và `candidates`; thêm hàm truy vấn lọc theo `owner_id` và `update_candidate`. |
| `backend/app/user_store.py` | **Thêm** | Tầng truy cập dữ liệu bảng `users` (CRUD user, liên kết `google_sub`, tăng `token_version` khi đổi mật khẩu/khóa tài khoản, kiểm tra ràng buộc `LastAdmin` và `EmailTaken`). |
| `backend/app/models.py` | **Sửa** | Bổ sung các Pydantic schema cho User, Auth, OTP, Google Login, Password Reset, Candidate Pipeline (`CANDIDATE_STATUSES`, `UpdateCandidateRequest`), và Audit Log. |

#### D. Giao diện người dùng (`frontend/` -> `frontend-next/`)
| File | Hành động | Chi tiết thay đổi |
| :--- | :---: | :--- |
| `frontend/index.html` | **Xóa** | Gỡ bỏ giao diện đơn trang HTML/CSS/Vanilla JS cũ (1.998 dòng). |
| `frontend-next/next.config.ts` & `package.json` | **Thêm** | Khởi tạo dự án Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS v4; cấu hình rewrite proxy `/api/:path*` sang FastAPI backend để chạy cùng origin. |
| `frontend-next/src/lib/*` | **Thêm** | Client gọi API (`api.ts` tự đính kèm CSRF header & cookie), Context xác thực (`auth.tsx`, `useGuard.ts`), kiểu dữ liệu TypeScript (`types.ts`) và helper gọi API `jobs.ts`, `admin.ts`. |
| `frontend-next/src/app/login/page.tsx` | **Thêm** | Giao diện thiết lập Admin đầu tiên, Đăng nhập, Nhập OTP 2FA, Đăng nhập Google, Đăng ký, Xác minh email và Quên/Đặt lại mật khẩu. |
| `frontend-next/src/app/(app)/*` | **Thêm** | Khu vực người dùng đã đăng nhập: danh sách vị trí (`/jobs`), tạo vị trí mới (`/jobs/new`), chi tiết vị trí & tải CV / lọc / chấm điểm / quản lý trạng thái ứng viên (`/jobs/[id]`), và quản lý tài khoản / xin nâng quyền Recruiter (`/account`). |
| `frontend-next/src/app/admin/*` | **Thêm** | Bảng điều khiển Admin: tổng quan (`/admin`), quản lý người dùng & duyệt yêu cầu Recruiter (`/admin/users`), quản lý toàn bộ vị trí (`/admin/jobs`), và xem nhật ký hệ thống (`/admin/audit`). |
| `frontend-next/src/components/*` | **Thêm** | Bộ UI component tái sử dụng (`ui.tsx`, `Brand.tsx`, `ThemeToggle.tsx`, `UserBox.tsx`, `GoogleButton.tsx`) và component tuyển dụng (`CandidateCard.tsx`, `CandidateCompareModal.tsx` so sánh ứng viên trực quan, `DropZone.tsx`, `bits.tsx`). |

#### E. Kiểm thử tự động (`backend/tests/`)
| File | Hành động | Chi tiết thay đổi |
| :--- | :---: | :--- |
| `backend/tests/conftest.py` | **Sửa** | Cập nhật fixture dùng DB tạm cho cả `storage` & `user_store`, đặt sẵn `OPENAI_API_KEY` / `OPENAI_MODEL` giả lập và helper xác thực cho test. |
| `backend/tests/test_api.py`, `test_extractor.py`, `test_matcher.py`, `test_ocr.py` | **Sửa** | Cập nhật mock từ Gemini sang OpenAI client, kiểm tra xác thực trên endpoint API và ràng buộc OCR chỉ nhận file ảnh. |
| `backend/tests/test_embeddings.py`, `test_parser.py`, `test_storage.py`, `__init__.py` | **Sửa** | Đồng bộ định dạng dòng/quyền file với test suite mới. |
| `backend/tests/test_auth_admin.py` | **Thêm** | Kiểm thử luồng setup admin đầu tiên, đăng ký, đăng nhập, quản trị user và bảo vệ admin cuối cùng. |
| `backend/tests/test_cookie_auth.py` & `test_session_security.py` | **Thêm** | Kiểm thử phiên đăng nhập qua Cookie `HttpOnly`, bảo vệ CSRF, thu hồi phiên qua `token_version` và chống brute-force. |
| `backend/tests/test_otp_login.py` | **Thêm** | Kiểm thử luồng đăng nhập 2 bước qua OTP email, giới hạn số lần nhập sai, hết hạn mã và gửi lại OTP. |
| `backend/tests/test_job_permissions.py` | **Thêm** | Kiểm thử phân quyền chi tiết giữa `admin`, `recruiter` (chủ job vs người khác) và `viewer` (chỉ thấy CV của mình, không thấy `recruiter_note`). |
| `backend/tests/test_candidate_pipeline.py` | **Thêm** | Kiểm thử chuyển trạng thái ứng viên (`new`, `shortlisted`, `interview`, `offered`, `hired`, `rejected`), ghi chú HR và gửi email thông báo. |
| `backend/tests/test_audit_and_email.py` | **Thêm** | Kiểm thử ghi nhật ký `audit_logs`, gửi email qua SMTP / Resend HTTPS API, xác minh email và đặt lại mật khẩu. |

#### F. Cấu hình, Tài liệu & Quy tắc AI Agent
| File | Hành động | Chi tiết thay đổi |
| :--- | :---: | :--- |
| `backend/.env.example` | **Sửa** | Đổi sang `OPENAI_API_KEY`/`OPENAI_MODEL`; bổ sung biến môi trường cho `JWT_SECRET`, `CORS_ORIGINS`, `COOKIE_SECURE`, `ADMIN_EMAIL`, `GOOGLE_CLIENT_ID`, `RESEND_API_KEY` và cụm `SMTP_*` / `REQUIRE_LOGIN_OTP`. |
| `backend/requirements.txt` & `requirements-dev.txt` & `pytest.ini` | **Sửa** | Thêm `openai==1.58.0`, `PyJWT>=2.8`, `google-auth>=2.30`, `requests>=2.31`. |
| `README.md` & `ANALYSIS.md` | **Sửa** | Cập nhật toàn bộ tài liệu kiến trúc, hướng dẫn cài đặt Backend + `frontend-next`, bảng API endpoints mới, cơ chế phân quyền và luồng OpenAI. |
| `.agents/rules/auto-changelog.md` & `.agents/skills/*` | **Thêm** | Thiết lập quy tắc tự động cập nhật `CHANGES_SUMMARY.md` và bổ sung bộ kỹ năng hỗ trợ phát triển (`summarize-changes`, `antigravity-design-expert`, `systematic-debugging`). |

---

### 3. Ghi nhận theo chuẩn Auto-Changelog (4 ý cốt lõi)
- **File thay đổi:** `backend/app/*` (19 file sửa/thêm), `backend/tests/*` (16 file sửa/thêm), `backend/.env.example`, `backend/requirements.txt`, `frontend/index.html` (xóa), `frontend-next/*` (thêm mới toàn bộ), `README.md`, `ANALYSIS.md`, `.agents/*`.
- **Nội dung sửa:** Chuyển LLM/OCR sang OpenAI (`extractor.py`, `ocr.py`, `matcher.py`); thêm hệ thống Auth/JWT/Cookie+CSRF/Google OAuth/OTP 2FA (`security.py`, `auth_routes.py`, `otp_store.py`); phân quyền RBAC 3 cấp & ẩn ghi chú HR (`permissions.py`, `admin_routes.py`, `main.py`); gửi email Resend/SMTP (`mailer.py`); lưu vết `audit_logs` (`audit.py`); mở rộng DB SQLite (`storage.py`, `user_store.py`); xây dựng UI mới bằng Next.js (`frontend-next/`).
- **Lý do:** Đưa dự án từ bản thử nghiệm đơn người dùng dùng Gemini sang hệ thống tuyển dụng đa người dùng an toàn, phân tách rõ quyền giữa Admin - Nhà tuyển dụng - Ứng viên, hỗ trợ quy trình lọc/duyệt hồ sơ thực tế và đồng bộ sang hệ sinh thái OpenAI API.
- **Lưu ý / Rủi ro:**
  - Cần cấu hình `OPENAI_API_KEY`, `OPENAI_MODEL` và đặt `JWT_SECRET` cố định trong `backend/.env` (nếu không đặt `JWT_SECRET`, phiên đăng nhập sẽ bị đăng xuất mỗi khi khởi động lại server).
  - OCR qua OpenAI Vision hiện **chỉ nhận file ảnh (`image/*`)**, không còn nhận trực tiếp file PDF scan dạng ảnh như Gemini trước đây.
  - Khi chạy local qua `http://localhost:3000`, cần giữ `COOKIE_SECURE=false` để trình duyệt lưu được cookie phiên; khi lên production HTTPS bắt buộc bật `COOKIE_SECURE=true`.

---

### 4. Điểm cần kiểm tra (Test / Review Checklist)
1. **Biến môi trường & Khởi tạo lần đầu:** Kiểm tra luồng `/login` tự động chuyển sang màn hình **Thiết lập Admin đầu tiên** (`/api/auth/setup`) trên DB mới và ràng buộc `ADMIN_EMAIL` (nếu có đặt).
2. **Xác thực Cookie, CSRF & OTP 2FA:** Kiểm tra đăng nhập mật khẩu khi bật/tắt `REQUIRE_LOGIN_OTP`, gửi email qua Resend API / SMTP, đăng nhập bằng Google OAuth và tự động thu hồi phiên cũ khi đổi mật khẩu.
3. **Cô lập dữ liệu & Phân quyền (RBAC):** Đảm bảo tài khoản `viewer` (ứng viên) chỉ xem/xóa được CV do chính mình tải lên, tuyệt đối không đọc được `recruiter_note` của HR và không gọi được API sửa trạng thái ứng viên hay xóa Job.
4. **Trích xuất AI & Giới hạn OCR:** Kiểm tra upload CV dạng `.pdf` có text, `.docx`, ảnh `.png`/`.jpg` (OCR OpenAI Vision) và xác nhận thông báo lỗi rõ ràng khi tải lên PDF scan không có lớp text.
5. **Tương thích DB cũ (Migration):** Nếu nâng cấp trên file `cv_matcher.db` có sẵn từ phiên bản trước, kiểm tra `storage.init_db()` tự bổ sung đầy đủ các cột `owner_id`, `status`, `recruiter_note` mà không làm mất dữ liệu cũ.
6. **Dọn dẹp dependency thừa (Gợi ý Review):** `google-genai` vẫn còn trong `backend/requirements.txt` dù code đã chuyển sang `openai`; có thể cân nhắc gỡ bỏ nếu không còn kế hoạch dùng song song.
