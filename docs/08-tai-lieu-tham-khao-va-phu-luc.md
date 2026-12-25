# TÀI LIỆU THAM KHẢO VÀ PHỤ LỤC

## Tài liệu tham khảo (chuẩn IEEE)

[1] N. Reimers and I. Gurevych, "Sentence-BERT: Sentence Embeddings using Siamese BERT-Networks," in *Proc. 2019 Conf. Empirical Methods in Natural Language Processing (EMNLP-IJCNLP)*, Hong Kong, China, 2019, pp. 3982–3992.

[2] T. Brown et al., "Language Models are Few-Shot Learners," in *Advances in Neural Information Processing Systems (NeurIPS)*, vol. 33, pp. 1877–1901, 2020.

[3] OWASP Foundation, "LLM01:2025 Prompt Injection," *OWASP Top 10 for Large Language Model Applications*. [Online]. Available: https://genai.owasp.org/llmrisk/llm01-prompt-injection/. [Accessed: Dec. 23, 2026].

[4] FastAPI, "FastAPI Documentation." [Online]. Available: https://fastapi.tiangolo.com/. [Accessed: Dec. 23, 2026].

[5] Vercel, "Next.js Documentation." [Online]. Available: https://nextjs.org/docs. [Accessed: Dec. 23, 2026].

[6] PostgreSQL Global Development Group, "PostgreSQL 16 Documentation: SELECT — FOR UPDATE SKIP LOCKED & JSON Types." [Online]. Available: https://www.postgresql.org/docs/16/. [Accessed: Dec. 23, 2026].

[7] OpenAI, "OpenAI API Reference — Chat Completions & Vision." [Online]. Available: https://platform.openai.com/docs/api-reference. [Accessed: Dec. 23, 2026].

[8] M. Jones, J. Bradley, and N. Sakimura, "JSON Web Token (JWT)," *RFC 7519*, Internet Engineering Task Force (IETF), May 2015.

[9] C. Percival and S. Josefsson, "The scrypt Password-Based Key Derivation Function," *RFC 7914*, Internet Engineering Task Force (IETF), Aug. 2016.

[10] Quốc hội nước Cộng hòa xã hội chủ nghĩa Việt Nam, *Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15*, 2025.

[11] Chính phủ nước Cộng hòa xã hội chủ nghĩa Việt Nam, *Nghị định 356/2025/NĐ-CP quy định chi tiết một số điều và biện pháp thi hành Luật Bảo vệ dữ liệu cá nhân*, 2025. [Online]. Available: https://thuvienphapluat.vn/van-ban/Quyen-dan-su/Nghi-dinh-356-2025-ND-CP-huong-dan-Luat-Bao-ve-du-lieu-ca-nhan-687428.aspx. [Accessed: Dec. 23, 2026].

[12] PwC Vietnam, "New Rules on Personal Data Protection in Vietnam," Jan. 2026. [Online]. Available: https://www.pwc.com/vn/vn/publications/2026/20260128-new-rules-personal-data-protection.pdf. [Accessed: Dec. 23, 2026].

---

## Phụ lục A. Danh mục biến môi trường

Bảng A.1 tổng hợp các biến môi trường cấu hình tại `backend/.env.example` (không bao gồm khóa API hay mật khẩu thực tế).

| Biến môi trường | Mặc định | Ý nghĩa |
|---|---|---|
| `OPENAI_API_KEY` | *(bắt buộc)* | Khóa xác thực gọi API OpenAI. |
| `OPENAI_MODEL` | `gpt-4o-mini` | Tên mô hình OpenAI dùng cho trích xuất, chấm điểm, OCR và phỏng vấn. |
| `DATABASE_URL` | `postgresql://...@localhost:5433/cv_matcher` | Chuỗi kết nối PostgreSQL chính. |
| `TEST_DATABASE_URL` | `.../cv_matcher_test` | Chuỗi kết nối PostgreSQL dành cho kiểm thử tự động `pytest`. |
| `DB_POOL_MIN_SIZE` / `DB_POOL_MAX_SIZE` | `1` / `10` | Kích thước tối thiểu và tối đa của `ConnectionPool`. |
| `ENABLE_OCR` | `true` | Bật hoặc tắt OCR cho ảnh và PDF quét. |
| `OCR_MAX_PDF_PAGES` | `10` | Số trang PDF quét tối đa được phép kết xuất để OCR. |
| `JWT_SECRET` | *(khóa tạm)* | Khóa bí mật ký token JWT; nên cấu hình cố định khi triển khai thực tế. |
| `ACCESS_TOKEN_MINUTES` | `480` | Thời hạn phiên đăng nhập tính bằng phút. |
| `ALLOW_REGISTRATION` | `true` | Cho phép người dùng mới tự đăng ký vai trò `viewer`. |
| `CORS_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Danh sách origin được gọi trực tiếp Backend (không chấp nhận `*`). |
| `COOKIE_SECURE` | `false` | Bắt buộc gửi cookie phiên qua HTTPS khi triển khai sản xuất. |
| `ADMIN_EMAIL` | *(trống)* | Giới hạn email được phép tạo tài khoản quản trị viên đầu tiên. |
| `GOOGLE_CLIENT_ID` | *(trống)* | Client ID bật tính năng đăng nhập bằng Google OAuth. |
| `RESEND_API_KEY` / `SMTP_HOST` | *(trống)* | Cấu hình gửi email qua Resend HTTPS API hoặc máy chủ SMTP. |
| `REQUIRE_EMAIL_VERIFICATION` | `auto` | Yêu cầu xác minh email khi đăng ký (tự bật khi cấu hình email). |
| `REQUIRE_LOGIN_OTP` | `auto` | Yêu cầu xác thực hai yếu tố OTP qua email khi đăng nhập mật khẩu. |
| `UPLOAD_MODE` | `async` | Chế độ xử lý upload CV (`async` qua hàng đợi hoặc `inline`). |
| `UPLOAD_WORKERS` | `2` | Số luồng worker nền mỗi tiến trình Backend. |
| `UPLOAD_MAX_ATTEMPTS` | `2` | Số lần thử tối đa đối với lỗi tạm thời khi xử lý CV. |
| `UPLOAD_MAX_BYTES` | `15728640` | Dung lượng tối đa mỗi tệp CV (15 MB). |
| `UPLOAD_STALE_SECONDS` | `600` | Thời gian coi tác vụ `processing` bị treo để đưa lại hàng đợi. |
| `UPLOAD_RETENTION_DAYS` | `7` | Số ngày lưu lịch sử tác vụ upload đã kết thúc (`done`/`failed`). |
| `SCORE_DIVERGENCE_THRESHOLD` | `35` | Ngưỡng cảnh báo chênh lệch điểm giữa Embedding và LLM. |

*Bảng A.1. Tổng hợp các biến môi trường cấu hình hệ thống.*

---

## Phụ lục B. Danh mục lệnh tự động hóa (`Makefile`)

| Lệnh | Mục đích |
|---|---|
| `make install` | Tạo `backend/venv`, cài đặt `requirements-dev.txt` và `npm install` cho Frontend. |
| `make dev` | Bật PostgreSQL Docker, chạy migration, khởi động song song Backend và Frontend. |
| `make db-up` / `make db-down` | Bật hoặc tắt container PostgreSQL (giữ nguyên dữ liệu volume). |
| `make db-backup` | Sao lưu cơ sở dữ liệu bằng `pg_dump -Fc` vào thư mục `backups/`. |
| `make migrate` / `make migrate-down` | Chạy `alembic upgrade head` hoặc lùi một phiên bản migration. |
| `make import-sqlite` | Chuyển dữ liệu từ SQLite cũ sang PostgreSQL. |
| `make test` | Bật PostgreSQL và chạy bộ kiểm thử `pytest`. |
| `make lint` | Chạy ESLint kiểm tra mã nguồn Frontend. |
| `make eval` / `make eval-live` | Chạy đánh giá ngưỡng/trọng số Hybrid (offline hoặc gọi API thật). |
| `make docker-up` / `make docker-down` | Build và khởi chạy hoặc dừng cụm 3 container (`db`, `backend`, `frontend`). |

*Bảng B.1. Danh mục các lệnh tự động hóa trong `Makefile`.*

---

## Phụ lục C. Danh mục mã sự kiện Audit Log

Bảng C.1 liệt kê các mã sự kiện được ghi nhận vào bảng `audit_logs` trong mã nguồn Backend.

| Mã sự kiện (`action`) | Nguồn ghi nhận | Ý nghĩa |
|---|---|---|
| `admin.setup` | `auth_routes.py` | Thiết lập tài khoản quản trị viên đầu tiên. |
| `user.verify_email` | `auth_routes.py` | Người dùng xác minh email qua liên kết. |
| `user.password_reset_self` | `auth_routes.py` | Người dùng tự đặt lại mật khẩu qua email. |
| `user.request_recruiter` | `auth_routes.py` | Tài khoản `viewer` gửi yêu cầu nâng quyền `recruiter`. |
| `user.google_auto_link` | `auth_routes.py` | Tự động liên kết Google với tài khoản đã xác minh email. |
| `user.google_link` | `auth_routes.py` | Người dùng chủ động liên kết tài khoản Google. |
| `user.create` | `admin_routes.py` | Quản trị viên tạo người dùng mới. |
| `user.approve_recruiter` | `admin_routes.py` | Quản trị viên duyệt yêu cầu nâng quyền `recruiter`. |
| `user.reject_recruiter` | `admin_routes.py` | Quản trị viên từ chối yêu cầu nâng quyền `recruiter`. |
| `user.role_change` | `admin_routes.py` | Quản trị viên thay đổi vai trò người dùng. |
| `user.lock` / `user.unlock` | `admin_routes.py` | Quản trị viên khóa hoặc mở khóa tài khoản. |
| `user.password_reset` | `admin_routes.py` | Quản trị viên đặt lại mật khẩu cho người dùng. |
| `user.verify_email_admin` | `admin_routes.py` | Quản trị viên xác minh email thủ công. |
| `job.delete` | `job_routes.py` | Xóa vị trí tuyển dụng (kèm số lượng CV bị xóa). |
| `job.weights_change` | `job_routes.py` | Thay đổi trọng số `embedding_weight` và tái tính điểm. |
| `candidate.auto_triage` | `candidate_routes.py` | Thực hiện sàng lọc nhanh và gửi email hàng loạt. |
| `candidate.status_change` | `candidate_routes.py` | Cập nhật trạng thái hồ sơ ứng viên hoặc gửi email đơn lẻ. |
| `candidate.interview_guide` | `candidate_routes.py` | Tạo mới hoặc tạo lại bộ câu hỏi phỏng vấn cá nhân hóa. |

*Bảng C.1. Danh mục các mã sự kiện nhật ký kiểm toán (`audit_logs`).*
