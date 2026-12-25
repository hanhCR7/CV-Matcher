# CHƯƠNG 7. ĐÁNH GIÁ VÀ KẾT LUẬN

Chương này tổng kết các kết quả đã đạt được của hệ thống **CV-JD Matcher**, phân tích sâu ba khía cạnh phi chức năng (bảo mật, hiệu năng, độ tin cậy), chỉ ra các hạn chế còn tồn tại dựa trên mã nguồn hiện hành và đề xuất hướng phát triển trong tương lai.

---

## 7.1. Kết quả đạt được

1. **Bảng đối chiếu mục tiêu và mức độ đạt:**

| Mục tiêu (Chương 1) | Bằng chứng / Chỉ số kiểm chứng | Mức đạt |
|---|---|---|
| Trích xuất & chuẩn hóa đa định dạng song ngữ | Hỗ trợ `.pdf`, `.docx`, `.txt`, `.md`, ảnh và OCR PDF quét (`backend/app/document/`); các bài test đơn vị liên quan vượt qua (Chương 6). | Đạt chức năng |
| Đối chiếu lai *Hybrid Matching* | `w = 40%` đạt `Spearman = 0.894`, `AUC fit/nofit = 1.000`, `AUC maybe/nofit = 0.958` trên 30 cặp mẫu (Bảng 6.3). | Đạt bước đầu (cần mở rộng tập dữ liệu) |
| An toàn AI (*Prompt Injection*) | Đã hiện thực 3 lớp bảo vệ trong `safety.py` [3] và đo định lượng trên 50 mẫu song ngữ (`eval_safety.py`): **Precision 100.0%, Recall 100.0%, F1 100.0%, FPR 0.0%**. | Đạt baseline định lượng |
| Quy trình nghiệp vụ tuyển dụng & kiểm thử | 110/110 unit test (không cần DB) vượt qua trên bộ kiểm thử v2; các test tích hợp PostgreSQL chạy qua `make test` và GitHub Actions CI. | Đạt unit test, cần chạy lại tích hợp trên DB thật |

*Bảng 7.1. Đối chiếu mục tiêu đề tài với bằng chứng kiểm chứng thực tế.*

---

## 7.2. Đánh giá bảo mật, hiệu năng và độ tin cậy

### 7.2.1. Bảo mật

Hệ thống áp dụng nhiều lớp phòng vệ (*defense-in-depth*) ở cả tầng web lẫn tầng AI:

- **Tầng xác thực và phiên làm việc:** Mật khẩu băm bằng `scrypt` kèm so sánh hằng thời gian `hmac.compare_digest` (`backend/app/auth/security.py:39-57`); JWT phân tách theo trường `purpose` (`access`, `verify_email`, `reset_password`, `login_2fa`); thu hồi token ngay khi đổi mật khẩu qua `token_version` (`backend/app/core/permissions.py:31-33`); cookie `cvm_session` mang cờ `HttpOnly` + `SameSite=Lax` kết hợp *double-submit* CSRF (`backend/app/auth/security.py:93-121`).
- **Tầng kiểm soát truy cập:** Phân quyền RBAC chặt chẽ tại máy chủ (`require_writer`, `require_admin`, `ensure_can_modify_job`, `ensure_can_modify_candidate`), ẩn dữ liệu nội bộ HR khỏi vai trò `viewer` ngay tại API (`backend/app/api/candidate_routes.py:121-123`).
- **Tầng AI và xuất dữ liệu:** Phòng chống *Prompt Injection* bằng ba lớp (làm sạch/bọc thẻ `<untrusted_document>`, regex phát hiện trên cả văn bản gốc lẫn JSON, cảnh báo sai lệch Embedding – LLM >= 35 điểm, `backend/app/matching/safety.py:17-124`) và chống *CSV Formula Injection* (`backend/app/candidate/exporter.py:52-59`).

### 7.2.2. Hiệu năng

Các nút thắt hiệu năng phổ biến đã được xử lý trực tiếp trong mã nguồn:

- **Hàng đợi bất đồng bộ:** Yêu cầu `POST /api/jobs/{id}/candidates` trả về ngay HTTP `202` và đẩy công việc xử lý nặng (OCR, Embedding, LLM) sang các luồng *worker* nền (`backend/app/job/queue.py:1-10`).
- **Triệt tiêu truy vấn N+1:** Danh sách vị trí dùng `LEFT JOIN` gom nhóm số lượng CV (`backend/app/job/storage.py:157-169`); Dashboard quản lý gom toàn bộ ứng viên theo `job_id` bằng một truy vấn duy nhất (`list_candidates_by_managed_jobs`, `storage.py:279-307`); tái tính điểm hàng loạt và đánh dấu gửi email dùng Batch UPDATE với `UNNEST` (`storage.py:217-225, 355-369`).
- **Tải lười mô hình (*lazy loading*):** Mô hình `SentenceTransformer` chỉ được nạp một lần duy nhất với khóa `threading.Lock`, tránh tình trạng hai yêu cầu đầu tiên cùng nạp ~470 MB mô hình vào RAM (`backend/app/matching/embeddings.py:16-39`).

### 7.2.3. Độ tin cậy

- **An toàn đồng thời trên PostgreSQL:** Dùng `pg_advisory_xact_lock` khi tạo quản trị viên đầu tiên, `FOR UPDATE` khi kiểm tra không hạ quyền/khóa quản trị viên cuối cùng, và `FOR UPDATE SKIP LOCKED` khi nhận tác vụ trong hàng đợi `upload_jobs`.
- **Tự phục hồi và suy giảm mềm:** Worker tự thử lại lỗi tạm thời, tự khôi phục tác vụ `processing` bị treo quá 600 giây (`recover_stale`), dọn bản ghi cũ quá 7 ngày (`purge_finished`); hệ thống vẫn chấm điểm được bằng khớp chuỗi nếu mô hình Embedding không tải được (`embeddings.py:76-82`).

---

## 7.3. Hạn chế hiện tại và hướng phát triển

### 7.3.1. Hạn chế hiện tại

Dựa trên phân tích mã nguồn, hệ thống vẫn còn một số giới hạn kỹ thuật cần lưu ý:

1. **Giới hạn tốc độ (*rate limiting*) — Đã nâng cấp lên Redis (có fallback RAM):** `LoginThrottle`, `register_throttle` và `email_throttle` (`backend/app/auth/security.py`) nay dùng Redis sliding-window (`ZSET`) khi cấu hình `REDIS_URL`, tự fallback về bộ nhớ RAM khi chạy dev/test không có Redis.
2. **Lưu trữ tệp CV gốc — Đã bổ sung Object Storage S3/MinIO tùy chọn:** `backend/app/job/object_storage.py` hỗ trợ lưu tệp gốc, tự tạo bucket, cấp presigned URL qua `S3_PUBLIC_ENDPOINT_URL` (`GET /api/candidates/{id}/file`) và nút xem/tải trực tiếp trong `CandidateDetailPanel`. Khi chưa đặt `S3_BUCKET`, hệ thống vẫn chạy bình thường bằng hàng đợi `BYTEA` tạm thời (`content = NULL` sau khi xử lý).
3. **Kích thước tập dữ liệu kiểm chuẩn CV–JD còn nhỏ:** Tập `backend/eval/dataset.json` hiện vẫn có **30 cặp CV–JD** (trong đó `fit = 6`, `maybe = 11`, `nofit = 13`). Cần mở rộng tập nhãn lớn hơn và đa dạng ngành nghề hơn để hiệu chỉnh chắc chắn các ngưỡng điểm `90/75/50` và `SKILL_MATCH_THRESHOLD = 0.62` sau khi bổ sung chấm điểm `preferred_skills`.
4. **Chi phí OCR và giới hạn trang:** Đã bổ sung biến cấu hình `OCR_DETAIL` (`high`/`low`/`auto`) trong `backend/app/document/ocr.py` để kiểm soát chi phí token; tuy nhiên hệ thống vẫn dựa vào OpenAI Vision và giới hạn mặc định `10` trang PDF quét.
5. **Đánh giá định lượng Prompt Injection & đo hiệu năng:** Đã bổ sung bộ kiểm chuẩn baseline 50 mẫu (`backend/eval/safety_dataset.json`, `eval_safety.py`: Precision/Recall/F1 = 100%, FPR = 0%) và structured request logging kèm `X-Request-ID` / `duration_ms`. Vẫn cần mở rộng thêm mẫu tấn công diễn đạt né lọc/paraphrase và thống kê chi phí token OpenAI theo ngày.
6. **Chuyển dữ liệu CV cho bên thứ ba xuyên biên giới:** Đã bổ sung cờ xác nhận đồng ý (**Consent**, lưu `consent_at`) trên giao diện nộp CV và tùy chọn **PII masking** (`PII_MASKING_ENABLED=true`, `backend/app/matching/pii.py`) để che email/SĐT/CCCD/họ tên trước khi gửi OpenAI. Khi vận hành chính thức vẫn cần hoàn thiện đánh giá tác động pháp lý theo Luật BVDLCN 91/2025/QH15 [10] và Nghị định 356/2025/NĐ-CP [11], [12].

### 7.3.2. Hướng phát triển

1. **Tích hợp Redis cho Rate Limiting và phân phối tác vụ:** Chuyển `LoginThrottle` sang Redis (hoặc bộ giới hạn tại API Gateway) để đồng bộ khi mở rộng theo chiều ngang (*horizontal scaling*).
2. **Lưu trữ tệp gốc bằng Object Storage (S3 / MinIO):** Lưu giữ tệp CV gốc có mã hóa và cấp liên kết tải có thời hạn (*presigned URL*) cho nhà tuyển dụng, đồng thời giảm tải nhị phân `BYTEA` trên PostgreSQL.
3. **Mở rộng tập đánh giá và tinh chỉnh mô hình:** Bổ sung thêm các cặp CV–JD đa ngành nghề tiếng Việt (gồm cả mẫu chứa *Prompt Injection* thực tế) vào `backend/eval/dataset.json` để đánh giá khả năng phòng vệ định lượng.
4. **Hỗ trợ tìm kiếm ngữ nghĩa với `pgvector`:** Tận dụng phần mở rộng `pgvector` ngay trên PostgreSQL để lưu vector nhúng của CV và JD, cho phép tìm kiếm nhanh ứng viên tiềm năng chéo giữa nhiều vị trí tuyển dụng (*talent pool matching*).
