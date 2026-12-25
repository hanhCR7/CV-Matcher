# CHƯƠNG 3. PHÂN TÍCH YÊU CẦU

Chương này mô tả các tác nhân (*actor*) tham gia tương tác với hệ thống **CV-JD Matcher**, tổng hợp danh sách yêu cầu chức năng (*Functional Requirements* — FR) và yêu cầu phi chức năng (*Non-Functional Requirements* — NFR), đồng thời trình bày sơ đồ *Use Case* tổng thể và đặc tả từng ca sử dụng dựa trên hành vi thực tế của mã nguồn.

---

## 3.1. Các tác nhân hệ thống

Dựa trên cơ chế kiểm soát truy cập dựa trên vai trò (*Role-Based Access Control* — RBAC) tại `backend/app/core/permissions.py:42-74` và các tích hợp bên ngoài trong `backend/app/`, hệ thống có bảy tác nhân chính gồm bốn tác nhân người dùng và ba hệ thống ngoài. Bảng 3.1 liệt kê vai trò cụ thể của từng tác nhân.

| Mã | Tác nhân | Loại | Mô tả và quyền hạn trong mã nguồn |
|---|---|---|---|
| AC-01 | Khách (chưa đăng nhập) | Người dùng | Thiết lập quản trị viên đầu tiên khi chưa có tài khoản (`backend/app/api/auth_routes.py:61-88`), đăng ký tài khoản `viewer`, xác minh email, đăng nhập mật khẩu/Google, yêu cầu đặt lại mật khẩu. |
| AC-02 | Ứng viên / Người xem (`viewer`) | Người dùng | Xem danh sách vị trí tuyển dụng, nộp CV vào một vị trí, xem kết quả đối chiếu của **chính mình** (bị ẩn ghi chú nội bộ và câu hỏi phỏng vấn của HR, `backend/app/api/candidate_routes.py:121-123`), xóa CV của chính mình, gửi yêu cầu nâng quyền lên `recruiter`. |
| AC-03 | Nhà tuyển dụng (`recruiter`) | Người dùng | Có mọi quyền của `viewer`; được tạo vị trí tuyển dụng (JD) mới, chỉnh sửa trọng số chấm điểm, xem toàn bộ CV, phân loại tự động, gửi email thông báo, sinh bộ câu hỏi phỏng vấn, xuất CSV và xóa đối với các vị trí **do chính mình tạo** (`backend/app/core/permissions.py:55-68`). |
| AC-04 | Quản trị viên (`admin`) | Người dùng | Toàn quyền trên mọi vị trí và hồ sơ; quản lý danh sách người dùng (tạo, đổi vai trò, khóa/mở khóa, đặt lại mật khẩu, xác minh email thủ công), duyệt yêu cầu nâng quyền `recruiter`, và tra cứu nhật ký hoạt động `audit_logs` (`backend/app/api/admin_routes.py:11-144`). |
| AC-05 | OpenAI API | Hệ thống ngoài | Trích xuất cấu trúc JSON cho JD/CV (`backend/app/document/extractor.py:101-110`), OCR ảnh và PDF quét bằng Vision (`backend/app/document/ocr.py:80-106`), chấm điểm/giải thích phù hợp (`backend/app/matching/matcher.py:134`) và sinh bộ câu hỏi phỏng vấn (`backend/app/candidate/interview.py:53`). |
| AC-06 | Google OAuth | Hệ thống ngoài | Cấp và hỗ trợ xác minh ID token cho chức năng đăng nhập bằng Google và liên kết tài khoản (`backend/app/api/auth_routes.py:381-456`). |
| AC-07 | Resend / SMTP Mailer | Hệ thống ngoài | Gửi email xác minh đăng ký, liên kết đặt lại mật khẩu, mã OTP đăng nhập 2FA và thông báo trạng thái tuyển dụng cho ứng viên (`backend/app/core/mailer.py:66-203`). |

*Bảng 3.1. Danh sách các tác nhân tương tác với hệ thống.*

---

## 3.2. Yêu cầu chức năng và phi chức năng

### 3.2.1. Yêu cầu chức năng (FR)

Bảng 3.2 tổng hợp các yêu cầu chức năng đã được hiện thực đầy đủ trong mã nguồn.

| Mã | Nhóm chức năng | Mô tả yêu cầu | Nguồn mã nguồn |
|---|---|---|---|
| FR-01 | Xác thực & Tài khoản | Thiết lập tài khoản `admin` đầu tiên an toàn (chỉ cho phép khi bảng `users` trống). | `backend/app/api/auth_routes.py:61-88` |
| FR-02 | Xác thực & Tài khoản | Tự đăng ký tài khoản `viewer`, hỗ trợ gửi và xác minh email qua token JWT. | `backend/app/api/auth_routes.py:165-248` |
| FR-03 | Xác thực & Tài khoản | Đăng nhập bằng email/mật khẩu, tự động yêu cầu OTP 6 chữ số (2FA) qua email khi cấu hình SMTP/Resend. | `backend/app/api/auth_routes.py:91-136, 315-363` |
| FR-04 | Xác thực & Tài khoản | Đăng nhập và liên kết tài khoản bằng Google OAuth (tự liên kết an toàn nếu email đã xác minh). | `backend/app/api/auth_routes.py:402-470` |
| FR-05 | Xác thực & Tài khoản | Quên mật khẩu, đặt lại mật khẩu qua liên kết hết hạn 30 phút và tự đổi mật khẩu (thu hồi token cũ qua `token_version`). | `backend/app/api/auth_routes.py:144-160, 251-300` |
| FR-06 | Quản lý vị trí (JD) | Tạo JD từ văn bản thuần hoặc tải tệp (`.pdf`, `.docx`, `.txt`, `.md`, ảnh), tự trích xuất JSON có cấu trúc. | `backend/app/api/job_routes.py:29-61` |
| FR-07 | Quản lý vị trí (JD) | Xem danh sách vị trí kèm số lượng CV, xem chi tiết JD, xóa JD (tự xóa cascade CV liên quan). | `backend/app/api/job_routes.py:64-89` |
| FR-08 | Chấm điểm & Trọng số | Điều chỉnh trọng số `embedding_weight` (0–100%) và tính lại `final_score` cho toàn bộ ứng viên của vị trí. | `backend/app/api/job_routes.py:92-126` |
| FR-09 | Nộp & Xử lý CV | Nộp nhiều CV cùng lúc vào hàng đợi bất đồng bộ (HTTP 202), cho phép theo dõi trạng thái (`queued`, `processing`, `done`, `failed`) qua polling. | `backend/app/api/candidate_routes.py:36-107` |
| FR-10 | An toàn AI | Phát hiện dấu hiệu *Prompt Injection* trên cả văn bản gốc và JSON trích xuất; cảnh báo khi điểm Embedding và LLM lệch >= 35 điểm. | `backend/app/matching/safety.py:60-124` |
| FR-11 | Tuyển dụng & Phản hồi | Sàng lọc nhanh tự động (`auto-triage`) theo ngưỡng Shortlist / Từ chối, tùy chọn gửi email hàng loạt có bỏ qua hồ sơ đã gửi hoặc có cảnh báo. | `backend/app/api/candidate_routes.py:149-310` |
| FR-12 | Tuyển dụng & Phản hồi | Cập nhật trạng thái hồ sơ (`new`, `shortlisted`, `interview`, `hired`, `rejected`), ghi chú HR và gửi email thông báo đơn lẻ. | `backend/app/api/candidate_routes.py:313-376` |
| FR-13 | Phỏng vấn & Báo cáo | Sinh bộ câu hỏi phỏng vấn cá nhân hóa (5–8 câu) dựa trên CV, JD và kết quả đối chiếu; lưu trữ để tái sử dụng. | `backend/app/api/candidate_routes.py:379-410` |
| FR-14 | Phỏng vấn & Báo cáo | Xuất bảng xếp hạng ứng viên ra tệp CSV chuẩn UTF-8 có BOM, lọc theo trạng thái nhưng giữ nguyên thứ hạng gốc. | `backend/app/api/candidate_routes.py:126-146` |
| FR-15 | Quản trị hệ thống | Quản lý người dùng (tạo, đổi vai trò, khóa/mở khóa, đặt lại mật khẩu, duyệt nâng quyền `recruiter`) và xem nhật ký kiểm toán (`audit_logs`). | `backend/app/api/admin_routes.py:21-144` |

*Bảng 3.2. Danh sách yêu cầu chức năng (FR) của hệ thống.*

### 3.2.2. Yêu cầu phi chức năng (NFR)

Bảng 3.3 liệt kê các yêu cầu phi chức năng có cơ sở kiểm chứng trực tiếp trong mã nguồn và cấu hình.

| Mã | Nhóm | Mô tả yêu cầu | Hiện thực trong mã nguồn |
|---|---|---|---|
| NFR-01 | Bảo mật | Chống XSS đánh cắp phiên, chống CSRF, băm mật khẩu mạnh, chống đoán mật khẩu/OTP. | Cookie `HttpOnly` + `SameSite=Lax`, CSRF *double-submit* (`backend/app/auth/security.py:93-121`), `scrypt` (`security.py:39-57`), `LoginThrottle` (`security.py:221-277`). |
| NFR-02 | An toàn AI | Cách ly dữ liệu đầu vào không tin cậy khỏi chỉ dẫn hệ thống (*system prompt*). | `wrap_untrusted` loại ký tự ẩn và bọc thẻ `<untrusted_document>` (`backend/app/matching/safety.py:72-84`). |
| NFR-03 | Hiệu năng & Khả năng đáp ứng | Không chặn luồng API khi tải lên nhiều CV; tránh truy vấn N+1 trên trang danh sách và bảng điều khiển. | Hàng đợi `upload_jobs` bất đồng bộ (`backend/app/job/queue.py:1-10`); truy vấn gom nhóm bằng `LEFT JOIN` và Batch UPDATE bằng `UNNEST` (`backend/app/job/storage.py:157-169, 217-225`). |
| NFR-04 | Độ tin cậy & Tự phục hồi | Tác vụ upload tồn tại qua lần khởi động lại; tự thử lại lỗi tạm thời và khôi phục tác vụ treo. | `recover_stale()` và cơ chế retry tối đa `UPLOAD_MAX_ATTEMPTS=2` (`backend/app/job/queue.py:48-55, 148-159, 195-215`). |
| NFR-05 | Khả năng suy giảm mềm | Vẫn hoạt động khi mô hình Embedding không tải được; bảo vệ dữ liệu CSV trước Formula Injection. | Fallback so khớp chuỗi trong `embeddings.py:76-82`; thêm tiền tố nháy đơn trong `exporter.py:52-59`. |
| NFR-06 | Triển khai & Kiểm thử | Đóng gói bằng Docker Compose, kiểm tra tự động CI cho cả Backend và Frontend. | `docker-compose.yml:1-67`, `.github/workflows/ci.yml:1-68`. |

*Bảng 3.3. Danh sách yêu cầu phi chức năng (NFR) của hệ thống.*

---

## 3.3. Sơ đồ Use Case

Hình 3.1 minh họa tổng quan các nhóm ca sử dụng của hệ thống **CV-JD Matcher** và mối quan hệ với bốn tác nhân người dùng chính.

```mermaid
flowchart LR
    Guest["Khách (AC-01)"]
    Viewer["Ứng viên / Viewer (AC-02)"]
    Recruiter["Nhà tuyển dụng (AC-03)"]
    Admin["Quản trị viên (AC-04)"]

    subgraph SYS["Hệ thống CV-JD Matcher"]
        UC01(["UC-01: Thiết lập Admin đầu tiên"])
        UC02(["UC-02: Đăng ký & Xác minh email"])
        UC03(["UC-03: Đăng nhập mật khẩu / 2FA OTP / Google"])
        UC04(["UC-04: Quên & Đổi mật khẩu"])
        UC05(["UC-05: Xin nâng quyền Recruiter"])
        UC06(["UC-06: Xem vị trí & Nộp CV"])
        UC07(["UC-07: Xem kết quả & Xóa CV cá nhân"])
        UC08(["UC-08: Tạo & Quản lý vị trí JD"])
        UC09(["UC-09: Điều chỉnh trọng số Hybrid"])
        UC10(["UC-10: Sàng lọc nhanh & Gửi email hàng loạt"])
        UC11(["UC-11: Cập nhật trạng thái, Ghi chú & Gửi email"])
        UC12(["UC-12: Sinh bộ câu hỏi phỏng vấn"])
        UC13(["UC-13: Xuất báo cáo CSV"])
        UC14(["UC-14: Quản lý người dùng & Duyệt quyền"])
        UC15(["UC-15: Xem nhật ký Audit Log"])
    end

    Guest --> UC01
    Guest --> UC02
    Guest --> UC03
    Guest --> UC04

    Viewer --> UC03
    Viewer --> UC04
    Viewer --> UC05
    Viewer --> UC06
    Viewer --> UC07

    Recruiter --> UC06
    Recruiter --> UC08
    Recruiter --> UC09
    Recruiter --> UC10
    Recruiter --> UC11
    Recruiter --> UC12
    Recruiter --> UC13

    Admin --> UC08
    Admin --> UC10
    Admin --> UC11
    Admin --> UC12
    Admin --> UC13
    Admin --> UC14
    Admin --> UC15
```

*Hình 3.1. Sơ đồ Use Case tổng thể của hệ thống CV-JD Matcher.*

Từ Hình 3.1 có thể nhận thấy sự phân tách rõ ràng giữa nhóm chức năng xác thực công khai (`UC-01` đến `UC-04`), nhóm chức năng dành cho ứng viên chỉ tác động trên dữ liệu cá nhân (`UC-05` đến `UC-07`), nhóm nghiệp vụ tuyển dụng theo quyền sở hữu (`UC-08` đến `UC-13`), và nhóm quản trị hệ thống (`UC-14`, `UC-15`).

Để làm rõ mối quan hệ giữa các ca sử dụng (`include`, `extend`) và sự tương tác với các tác nhân hệ thống ngoài (`AC-05`, `AC-06`, `AC-07`), các phân hệ chính được tách thành hai sơ đồ chi tiết tại Hình 3.2 và Hình 3.3.

```mermaid
flowchart LR
    Guest["Khách (AC-01)"]
    Viewer["Ứng viên / Viewer (AC-02)"]
    Admin["Quản trị viên (AC-04)"]
    GOOG["Google OAuth (AC-06)"]
    MAIL["Resend / SMTP (AC-07)"]

    subgraph AUTH["Phân hệ Xác thực, Tài khoản & Phân quyền"]
        UC01(["UC-01: Thiết lập Admin đầu tiên"])
        UC02(["UC-02: Đăng ký tài khoản"])
        UC02a(["Xác minh email qua JWT"])
        UC03(["UC-03: Đăng nhập mật khẩu"])
        UC03a(["Xác thực 2FA mã OTP"])
        UC03b(["Đăng nhập Google OAuth"])
        UC04(["UC-04: Quên & Đổi mật khẩu"])
        UC05(["UC-05: Xin nâng quyền Recruiter"])
        UC14(["UC-14: Quản lý người dùng & Duyệt quyền"])
        UC15(["UC-15: Xem nhật ký Audit Log"])
    end

    Guest --> UC01
    Guest --> UC02
    Guest --> UC03
    Guest --> UC04
    Viewer --> UC03
    Viewer --> UC04
    Viewer --> UC05
    Admin --> UC14
    Admin --> UC15

    UC02 -.->|extend nếu bật SMTP| UC02a
    UC02a --> MAIL
    UC03 -.->|extend nếu bật 2FA| UC03a
    UC03a --> MAIL
    UC03b --> GOOG
    Viewer --> UC03b
    Guest --> UC03b
    UC04 -.->|include khi quên MK| MAIL
```

*Hình 3.2. Sơ đồ Use Case chi tiết — Phân hệ Xác thực, Tài khoản và Phân quyền.*

```mermaid
flowchart LR
    Viewer["Ứng viên / Viewer (AC-02)"]
    Recruiter["Nhà tuyển dụng (AC-03)"]
    Admin["Quản trị viên (AC-04)"]
    OAI["OpenAI API (AC-05)"]
    MAIL["Resend / SMTP (AC-07)"]

    subgraph REC["Phân hệ Tuyển dụng, Đối chiếu CV-JD & Báo cáo"]
        UC06(["UC-06: Nộp CV vào vị trí"])
        UC06a(["Đọc tài liệu & OCR nếu scan"])
        UC06b(["Trích xuất JSON & Chấm điểm lai"])
        UC06c(["Quét Prompt Injection & Cảnh báo lệch điểm"])
        UC07(["UC-07: Xem kết quả & Xóa CV cá nhân"])
        UC08(["UC-08: Tạo & Quản lý vị trí JD"])
        UC09(["UC-09: Điều chỉnh trọng số Hybrid"])
        UC10(["UC-10: Sàng lọc nhanh auto-triage"])
        UC10a(["Gửi email thông báo hàng loạt"])
        UC11(["UC-11: Cập nhật trạng thái & Ghi chú HR"])
        UC11a(["Gửi email thông báo đơn lẻ"])
        UC12(["UC-12: Sinh bộ câu hỏi phỏng vấn"])
        UC13(["UC-13: Xuất báo cáo CSV"])
    end

    Viewer --> UC06
    Viewer --> UC07
    Recruiter --> UC06
    Recruiter --> UC08
    Recruiter --> UC09
    Recruiter --> UC10
    Recruiter --> UC11
    Recruiter --> UC12
    Recruiter --> UC13
    Admin --> UC08
    Admin --> UC10
    Admin --> UC11
    Admin --> UC12
    Admin --> UC13

    UC06 -.->|include| UC06a
    UC06 -.->|include| UC06b
    UC06b -.->|include| UC06c
    UC08 -.->|include| UC06a
    UC10 -.->|extend nếu chọn gửi mail| UC10a
    UC11 -.->|extend nếu chọn gửi mail| UC11a

    UC06a --> OAI
    UC06b --> OAI
    UC12 --> OAI
    UC10a --> MAIL
    UC11a --> MAIL
```

*Hình 3.3. Sơ đồ Use Case chi tiết — Phân hệ Tuyển dụng, Đối chiếu CV–JD và Báo cáo.*

---

## 3.4. Đặc tả chi tiết từng Use Case

Bảng 3.4 đặc tả tóm tắt tiền điều kiện, luồng chính và hậu điều kiện của các *Use Case* trọng tâm trong hệ thống.

| Mã UC | Tên Use Case | Tác nhân | Tiền điều kiện | Luồng sự kiện chính | Hậu điều kiện / Ngoại lệ |
|---|---|---|---|---|---|
| UC-01 | Thiết lập Admin đầu tiên | Khách | Bảng `users` chưa có bản ghi nào. | Nhập email, tên, mật khẩu (khớp `ADMIN_EMAIL` nếu được cấu hình). Hệ thống dùng `pg_advisory_xact_lock` tạo tài khoản `admin`. | Ghi `audit_logs` (`admin.setup`), cấp cookie phiên. Nếu đã có user → HTTP 409. |
| UC-02 | Đăng ký & Xác minh email | Khách | `ALLOW_REGISTRATION=true` và đã có admin. | Gửi thông tin đăng ký → tạo tài khoản `viewer` → nếu có SMTP/Resend thì gửi email chứa JWT `verify_email` → người dùng nhấn liên kết. | Tài khoản được đánh dấu `email_verified=TRUE`. Nếu email trùng → HTTP 409. |
| UC-03 | Đăng nhập (2FA OTP / Google) | Khách, Viewer, Recruiter, Admin | Tài khoản tồn tại và `is_active=TRUE`. | Nhập email/mật khẩu (hoặc gửi Google ID token). Nếu bật 2FA OTP thì hệ thống gửi mã 6 chữ số và yêu cầu xác thực ở bước 2. | Đặt cookie `cvm_session` (`HttpOnly`) và `cvm_csrf`. Sai quá ngưỡng → HTTP 429. |
| UC-04 | Quên & Đổi mật khẩu | Khách, Viewer, Recruiter, Admin | Tài khoản đang hoạt động. | Yêu cầu link `reset_password` (hạn 30 phút) hoặc nhập mật khẩu cũ/mới trong trang Tài khoản. | Cập nhật `password_hash`, tăng `token_version` để thu hồi mọi token cũ ngay lập tức. |
| UC-05 | Xin nâng quyền Recruiter | Viewer | Đã đăng nhập với vai trò `viewer`. | Nhấn gửi yêu cầu nâng quyền. | Cập nhật `recruiter_requested_at` và ghi `audit_logs`. Đang chờ duyệt → HTTP 409. |
| UC-06 | Xem vị trí & Nộp CV | Viewer, Recruiter, Admin | Đã đăng nhập; vị trí tồn tại. | Tải lên một hoặc nhiều tệp CV (`.pdf`, `.docx`, `.txt`, `.md`, ảnh). Hệ thống đưa vào bảng `upload_jobs` và trả HTTP 202. | Worker nền trích xuất, chấm điểm, quét an toàn và lưu vào `candidates`. Sai định dạng/quá dung lượng → đánh dấu `failed` ngay. |
| UC-07 | Xem kết quả & Xóa CV cá nhân | Viewer, Recruiter (chủ CV), Admin | Đã đăng nhập và sở hữu CV (hoặc là chủ job/`admin`). | Gọi API danh sách ứng viên (hệ thống tự lọc theo `owner_id` với `viewer` và xóa trống `recruiter_note`, `interview_guide`) hoặc xóa CV. | Nếu không phải chủ sở hữu CV hoặc chủ job/`admin` → HTTP 403. |
| UC-08 | Tạo & Quản lý vị trí JD | Recruiter, Admin | Đã đăng nhập vai trò `recruiter` hoặc `admin`. | Dán nội dung JD hoặc tải tệp JD. Hệ thống đọc văn bản (OCR nếu là ảnh/PDF quét) và gọi LLM trích xuất `ParsedJob`. | Lưu vào bảng `jobs`. Xóa job sẽ xóa cascade CV và ghi `audit_logs` (`job.delete`). |
| UC-09 | Điều chỉnh trọng số Hybrid | Recruiter (chủ job), Admin | Vị trí đã tồn tại. | Thay đổi `embedding_weight` trong khoảng 0–100%. | Tính lại `final_score` và `recommendation` bằng một câu Batch UPDATE (`UNNEST`), ghi `audit_logs`. |
| UC-10 | Sàng lọc nhanh & Gửi email hàng loạt | Recruiter (chủ job), Admin | Đã cấu hình SMTP/Resend nếu chọn gửi email. | Thiết lập ngưỡng Shortlist / Từ chối; hệ thống phân loại hồ sơ `new` bằng một câu UPDATE và gửi email song song (`ThreadPoolExecutor`) cho danh sách được duyệt. | Bỏ qua hồ sơ không có email, đã gửi cùng trạng thái (`last_notified_status`) hoặc có cảnh báo nếu không chọn tay. |
| UC-11 | Cập nhật trạng thái, Ghi chú & Gửi email | Recruiter (chủ job), Admin | Ứng viên tồn tại. | Đổi trạng thái (`new`/`shortlisted`/`interview`/`hired`/`rejected`), lưu ghi chú nội bộ và tùy chọn gửi email thông báo đơn lẻ. | Cập nhật `last_notified_status`, `last_notified_at` và ghi `audit_logs`. |
| UC-12 | Sinh bộ câu hỏi phỏng vấn | Recruiter (chủ job), Admin | Ứng viên tồn tại. | Gọi OpenAI sinh 5–8 câu hỏi cá nhân hóa (`category`, `question`, `why_ask`, `expected_signals`). | Lưu vào cột `interview_guide_json` để tái sử dụng, ghi `audit_logs`. |
| UC-13 | Xuất báo cáo CSV | Recruiter (chủ job), Admin | Vị trí tồn tại. | Chọn xuất toàn bộ hoặc lọc theo một trạng thái cụ thể. | Trả về tệp CSV UTF-8 có BOM, giữ nguyên thứ hạng gốc và chống Formula Injection. |
| UC-14 | Quản lý người dùng & Duyệt quyền | Admin | Đã đăng nhập vai trò `admin`. | Tạo tài khoản, đổi vai trò, duyệt/từ chối nâng quyền `recruiter`, khóa/mở khóa hoặc đặt lại mật khẩu. | Không cho phép hạ quyền hoặc khóa `admin` đang hoạt động cuối cùng (HTTP 409). |
| UC-15 | Xem nhật ký Audit Log | Admin | Đã đăng nhập vai trò `admin`. | Truy vấn tối đa 1.000 bản ghi gần nhất, tùy chọn lọc theo mã hành động `action`. | Trả về danh sách nhật ký sắp xếp mới nhất trước. |

*Bảng 3.4. Đặc tả tóm tắt các Use Case chính.*

---

## 3.5. Sơ đồ minh họa cho từng đặc tả Use Case

Để dễ hình dung trình tự tương tác của từng ca sử dụng trong Bảng 3.4, các sơ đồ tuần tự dưới đây minh họa trực quan luồng chính và nhánh lỗi tiêu biểu cho toàn bộ 15 Use Case (`UC-01` đến `UC-15`).

### UC-01: Thiết lập Admin đầu tiên

```mermaid
sequenceDiagram
    actor K as Khách
    participant UI as Giao diện Web
    participant API as Backend API
    participant DB as PostgreSQL

    K->>UI: Nhập email, tên, mật khẩu
    UI->>API: POST /api/auth/setup
    API->>DB: pg_advisory_xact_lock & kiểm tra users rỗng
    alt Bảng users đã có dữ liệu
        API-->>UI: 409 Conflict
    else Hợp lệ
        API->>DB: INSERT user (role=admin) & audit_logs
        API-->>UI: 200 OK (đặt cookie phiên)
    end
```

*Hình 3.4. Sơ đồ tuần tự cho UC-01: Thiết lập Admin đầu tiên.*

### UC-02: Đăng ký & Xác minh email

```mermaid
sequenceDiagram
    actor K as Khách
    participant UI as Giao diện Web
    participant API as Backend API
    participant MAIL as Resend / SMTP

    K->>UI: Nhập thông tin đăng ký
    UI->>API: POST /api/auth/register
    API-->>UI: Tạo tài khoản viewer
    opt Bật xác minh email
        API->>MAIL: Gửi liên kết JWT (hạn 24 giờ)
        K->>UI: Mở liên kết xác minh
        UI->>API: POST /api/auth/verify-email
        API-->>UI: Đặt email_verified=true & cấp phiên
    end
```

*Hình 3.5. Sơ đồ tuần tự cho UC-02: Đăng ký & Xác minh email.*

### UC-03: Đăng nhập mật khẩu / 2FA OTP / Google

```mermaid
sequenceDiagram
    actor U as Người dùng
    participant UI as Giao diện Web
    participant API as Backend API
    participant MAIL as Resend / SMTP

    U->>UI: Nhập email và mật khẩu
    UI->>API: POST /api/auth/login
    alt Sai thông tin hoặc bị khóa
        API-->>UI: 401 / 403 / 429
    else Hợp lệ & bật 2FA OTP
        API->>MAIL: Gửi mã OTP 6 chữ số (hạn 10 phút)
        API-->>UI: Yêu cầu mã OTP (otp_token)
        U->>UI: Nhập mã OTP
        UI->>API: POST /api/auth/otp/verify
        API-->>UI: 200 OK (cookie HttpOnly + CSRF)
    else Hợp lệ & không bật 2FA
        API-->>UI: 200 OK (cookie HttpOnly + CSRF)
    end
```

*Hình 3.6. Sơ đồ tuần tự cho UC-03: Đăng nhập mật khẩu kèm 2FA OTP.*

### UC-04: Quên & Đổi mật khẩu

```mermaid
sequenceDiagram
    actor U as Người dùng
    participant UI as Giao diện Web
    participant API as Backend API
    participant DB as PostgreSQL
    participant MAIL as Resend / SMTP

    alt Quên mật khẩu
        U->>UI: Nhập email
        UI->>API: POST /api/auth/forgot-password
        API->>MAIL: Gửi liên kết reset_password (30 phút)
        U->>UI: Mở liên kết & nhập mật khẩu mới
        UI->>API: POST /api/auth/reset-password
    else Đổi mật khẩu khi đã đăng nhập
        U->>UI: Nhập mật khẩu cũ và mới
        UI->>API: POST /api/auth/change-password
    end
    API->>DB: Cập nhật password_hash & tăng token_version
    API-->>UI: Thu hồi token cũ & phản hồi thành công
```

*Hình 3.7. Sơ đồ tuần tự cho UC-04: Quên & Đổi mật khẩu.*

### UC-05: Xin nâng quyền Recruiter

```mermaid
sequenceDiagram
    actor V as Ứng viên (viewer)
    participant UI as Giao diện Web
    participant API as Backend API
    participant DB as PostgreSQL

    V->>UI: Nhấn nút xin nâng quyền
    UI->>API: POST /api/auth/request-recruiter
    alt Đã gửi yêu cầu trước đó
        API-->>UI: 409 Conflict
    else Hợp lệ
        API->>DB: Cập nhật recruiter_requested_at & ghi audit_logs
        API-->>UI: 200 OK (chờ Admin duyệt)
    end
```

*Hình 3.8. Sơ đồ tuần tự cho UC-05: Xin nâng quyền Recruiter.*

### UC-06: Xem vị trí & Nộp CV

```mermaid
sequenceDiagram
    actor U as Người dùng
    participant UI as Giao diện Web
    participant API as Backend API
    participant Q as Worker / upload_jobs
    participant OAI as OpenAI API

    U->>UI: Kéo thả một hoặc nhiều tệp CV
    UI->>API: POST /api/jobs/{id}/candidates
    API-->>UI: 202 Accepted (queued / failed ngay nếu lỗi file)
    Q->>OAI: Đọc OCR (nếu scan), trích xuất JSON & chấm điểm lai
    OAI-->>Q: Kết quả đánh giá
    Q->>Q: Quét Prompt Injection & lưu candidates
    UI->>API: Polling GET /api/jobs/{id}/uploads
    API-->>UI: Cập nhật trạng thái done / failed
```

*Hình 3.9. Sơ đồ tuần tự cho UC-06: Xem vị trí & Nộp CV.*

### UC-07: Xem kết quả & Xóa CV cá nhân

```mermaid
sequenceDiagram
    actor V as Chủ CV / Chủ job / Admin
    participant UI as Giao diện Web
    participant API as Backend API
    participant DB as PostgreSQL

    alt Xem danh sách kết quả
        UI->>API: GET /api/jobs/{id}/candidates
        API->>DB: Truy vấn theo quyền sở hữu
        API-->>UI: Ẩn ghi chú & câu hỏi phỏng vấn nếu là viewer
    else Xóa CV
        V->>UI: Xác nhận xóa CV
        UI->>API: DELETE /api/candidates/{id}
        API->>DB: Kiểm tra quyền & xóa bản ghi
        API-->>UI: 200 OK (hoặc 403 nếu không có quyền)
    end
```

*Hình 3.10. Sơ đồ tuần tự cho UC-07: Xem kết quả & Xóa CV cá nhân.*

### UC-08: Tạo & Quản lý vị trí JD

```mermaid
sequenceDiagram
    actor HR as Recruiter / Admin
    participant UI as Giao diện Web
    participant API as Backend API
    participant OAI as OpenAI API
    participant DB as PostgreSQL

    HR->>UI: Dán văn bản hoặc tải tệp JD
    UI->>API: POST /api/jobs hoặc /api/jobs/upload
    API->>OAI: OCR (nếu cần) & trích xuất ParsedJob JSON
    OAI-->>API: Dữ liệu ParsedJob
    API->>DB: INSERT bảng jobs
    API-->>UI: 200 OK (JobOut)
```

*Hình 3.11. Sơ đồ tuần tự cho UC-08: Tạo & Quản lý vị trí JD.*

### UC-09: Điều chỉnh trọng số Hybrid

```mermaid
sequenceDiagram
    actor HR as Chủ job / Admin
    participant UI as Giao diện Web
    participant API as Backend API
    participant DB as PostgreSQL

    HR->>UI: Kéo thanh tỷ lệ embedding_weight (0-100%)
    UI->>API: PATCH /api/jobs/{id}/weights
    API->>DB: Cập nhật jobs & Batch UPDATE candidates (UNNEST)
    API->>DB: Ghi audit_logs (job.weights_change)
    API-->>UI: 200 OK (bảng xếp hạng mới)
```

*Hình 3.12. Sơ đồ tuần tự cho UC-09: Điều chỉnh trọng số Hybrid.*

### UC-10: Sàng lọc nhanh & Gửi email hàng loạt

```mermaid
sequenceDiagram
    actor HR as Chủ job / Admin
    participant UI as Giao diện Web
    participant API as Backend API
    participant DB as PostgreSQL
    participant MAIL as Resend / SMTP

    HR->>UI: Chọn ngưỡng Shortlist / Từ chối
    UI->>API: POST /api/jobs/{id}/candidates/auto-triage
    API->>DB: UPDATE trạng thái hồ sơ new theo ngưỡng
    opt Có chọn gửi email
        API->>API: Bỏ qua thiếu mail, đã gửi, hoặc có cảnh báo
        API->>MAIL: Gửi song song (ThreadPoolExecutor)
        API->>DB: Cập nhật last_notified_status
    end
    API-->>UI: 200 OK (thống kê + email_failures)
```

*Hình 3.13. Sơ đồ tuần tự cho UC-10: Sàng lọc nhanh & Gửi email hàng loạt.*

### UC-11: Cập nhật trạng thái, Ghi chú & Gửi email đơn lẻ

```mermaid
sequenceDiagram
    actor HR as Chủ job / Admin
    participant UI as Giao diện Web
    participant API as Backend API
    participant DB as PostgreSQL
    participant MAIL as Resend / SMTP

    HR->>UI: Đổi trạng thái, nhập ghi chú HR
    UI->>API: PATCH /api/candidates/{id}
    API->>DB: UPDATE candidates
    opt notify_email = true
        API->>MAIL: Gửi email thông báo đơn lẻ
        API->>DB: Ghi nhận last_notified_status
    end
    API->>DB: Ghi audit_logs (candidate.status_change)
    API-->>UI: 200 OK (CandidateOut)
```

*Hình 3.14. Sơ đồ tuần tự cho UC-11: Cập nhật trạng thái, Ghi chú & Gửi email đơn lẻ.*

### UC-12: Sinh bộ câu hỏi phỏng vấn

```mermaid
sequenceDiagram
    actor HR as Chủ job / Admin
    participant UI as Giao diện Web
    participant API as Backend API
    participant OAI as OpenAI API
    participant DB as PostgreSQL

    HR->>UI: Nhấn nút sinh câu hỏi phỏng vấn
    UI->>API: POST /api/candidates/{id}/interview-guide
    API->>OAI: Gửi CV, JD, kết quả đối chiếu
    OAI-->>API: 5-8 câu hỏi (JSON)
    API->>DB: Lưu interview_guide_json & ghi audit_logs
    API-->>UI: 200 OK (CandidateOut)
```

*Hình 3.15. Sơ đồ tuần tự cho UC-12: Sinh bộ câu hỏi phỏng vấn.*

### UC-13: Xuất báo cáo CSV

```mermaid
sequenceDiagram
    actor HR as Chủ job / Admin
    participant UI as Giao diện Web
    participant API as Backend API
    participant DB as PostgreSQL

    HR->>UI: Chọn xuất tất cả hoặc lọc theo trạng thái
    UI->>API: GET /api/jobs/{id}/candidates/export
    API->>DB: Lấy toàn bộ ứng viên để tính hạng gốc
    API->>API: Sinh CSV UTF-8 BOM & chống Formula Injection
    API-->>UI: 200 OK (tải tệp text/csv)
```

*Hình 3.16. Sơ đồ tuần tự cho UC-13: Xuất báo cáo CSV.*

### UC-14: Quản lý người dùng & Duyệt quyền

```mermaid
sequenceDiagram
    actor A as Quản trị viên (admin)
    participant UI as Giao diện Web
    participant API as Backend API
    participant DB as PostgreSQL

    A->>UI: Thao tác tạo / đổi vai trò / duyệt / khóa user
    UI->>API: POST hoặc PATCH /api/users/{id}
    API->>DB: Kiểm tra không khóa/hạ quyền admin cuối cùng (FOR UPDATE)
    alt Vi phạm ràng buộc admin cuối cùng
        API-->>UI: 409 Conflict
    else Hợp lệ
        API->>DB: Cập nhật users & ghi audit_logs
        API-->>UI: 200 OK (UserOut)
    end
```

*Hình 3.17. Sơ đồ tuần tự cho UC-14: Quản lý người dùng & Duyệt quyền.*

### UC-15: Xem nhật ký Audit Log

```mermaid
sequenceDiagram
    actor A as Quản trị viên (admin)
    participant UI as Giao diện Web
    participant API as Backend API
    participant DB as PostgreSQL

    A->>UI: Mở trang Audit Log (tùy chọn lọc action)
    UI->>API: GET /api/audit-logs?limit=...&action=...
    API->>DB: Truy vấn audit_logs sắp xếp mới nhất trước
    DB-->>API: Danh sách bản ghi
    API-->>UI: 200 OK (list AuditLogOut)
```

*Hình 3.18. Sơ đồ tuần tự cho UC-15: Xem nhật ký Audit Log.*
