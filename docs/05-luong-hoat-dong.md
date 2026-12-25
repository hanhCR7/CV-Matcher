# CHƯƠNG 5. LUỒNG HOẠT ĐỘNG

Chương này trình bày chi tiết bảy luồng hoạt động cốt lõi của hệ thống **CV-JD Matcher**. Mỗi luồng bao gồm mục đích, điều kiện đầu vào, biểu đồ tuần tự (*sequence diagram*), diễn giải từng bước, cơ chế xử lý lỗi và danh sách tệp mã nguồn liên quan.

---

## 5.1. Luồng thiết lập quản trị viên đầu tiên, đăng ký và xác minh email

- **Mục đích:** Khởi tạo tài khoản `admin` duy nhất khi hệ thống vừa triển khai và cho phép người dùng mới tự đăng ký tài khoản `viewer` kèm xác minh email (khi có cấu hình máy chủ email).
- **Điều kiện đầu vào:** Với thiết lập `admin`, bảng `users` phải trống và email khớp biến môi trường `ADMIN_EMAIL` (nếu có đặt). Với đăng ký, `ALLOW_REGISTRATION` không bị tắt và đã tồn tại ít nhất một `admin`.

```mermaid
sequenceDiagram
    actor U as Người dùng / Admin
    participant FE as Next.js UI
    participant API as auth_routes.py
    participant DB as user_store.py / PostgreSQL
    participant Mail as mailer.py (Resend/SMTP)

    U->>FE: Nhập email, tên, mật khẩu
    alt Thiết lập Admin đầu tiên
        FE->>API: POST /api/auth/setup
        API->>DB: pg_advisory_xact_lock(1001) & INSERT admin
        DB-->>API: User admin (email_verified=true)
        API-->>FE: 200 OK + Set-Cookie cvm_session, cvm_csrf
    else Tự đăng ký tài khoản viewer
        FE->>API: POST /api/auth/register
        API->>DB: INSERT viewer (email_verified=false)
        opt Có cấu hình SMTP / Resend
            API->>Mail: Gửi link JWT purpose=verify_email (24h)
        end
        alt Bắt buộc xác minh email
            API-->>FE: 200 OK (verification_required=true)
            U->>FE: Nhấn link /login?verify=token
            FE->>API: POST /api/auth/verify-email
            API->>DB: UPDATE email_verified=true
            API-->>FE: 200 OK + Set-Cookie cvm_session, cvm_csrf
        else Không bắt buộc xác minh
            API-->>FE: 200 OK + Set-Cookie cvm_session, cvm_csrf
        end
    end
```

*Hình 5.1. Biểu đồ tuần tự luồng thiết lập quản trị viên, đăng ký và xác minh email.*

- **Diễn giải & Xử lý lỗi:** Hai yêu cầu `/api/auth/setup` đồng thời được tuần tự hóa tuyệt đối bằng `pg_advisory_xact_lock(1001)` (`backend/app/auth/user_store.py:13, 149-151`); yêu cầu đến sau nhận HTTP `409`. Khi đăng ký, `register_throttle` giới hạn tần suất theo IP; email trùng trả HTTP `409`; nếu gửi email xác minh thất bại khi đang bắt buộc xác minh thì trả HTTP `503`.
- **Tệp liên quan:** `backend/app/api/auth_routes.py:61-88, 165-248`, `backend/app/auth/user_store.py:143-163`, `backend/app/core/mailer.py:114-125`.

---

## 5.2. Luồng đăng nhập mật khẩu kèm 2FA OTP và Google OAuth

- **Mục đích:** Xác thực người dùng an toàn bằng email/mật khẩu (kèm lớp bảo vệ thứ hai bằng mã OTP 6 chữ số qua email khi `require_login_otp` bật) hoặc bằng tài khoản Google OAuth 2.0.
- **Điều kiện đầu vào:** Tài khoản ở trạng thái `is_active=TRUE`; với đăng nhập Google cần cấu hình `GOOGLE_CLIENT_ID`.

```mermaid
sequenceDiagram
    actor U as Người dùng
    participant FE as Next.js UI
    participant API as auth_routes.py
    participant OTP as otp_store.py / PostgreSQL
    participant G as Google OAuth
    participant Mail as mailer.py

    alt Đăng nhập Email + Mật khẩu
        U->>FE: Nhập email, mật khẩu
        FE->>API: POST /api/auth/login
        API->>API: Kiểm tra login_throttle & verify_password(scrypt)
        opt require_login_otp = true
            API->>OTP: issue_otp() (HMAC-SHA256, 10 phút)
            API->>Mail: Gửi mã OTP 6 chữ số
            API-->>FE: 200 OK (otp_required=true, otp_token)
            U->>FE: Nhập mã OTP
            FE->>API: POST /api/auth/otp/verify
            API->>OTP: verify_and_consume_otp() (FOR UPDATE)
        end
        API-->>FE: 200 OK + Set-Cookie cvm_session, cvm_csrf
    else Đăng nhập Google
        U->>FE: Chọn tài khoản Google
        FE->>G: Nhận ID token
        FE->>API: POST /api/auth/google (credential)
        API->>G: verify_oauth2_token()
        API-->>FE: 200 OK + Set-Cookie cvm_session, cvm_csrf
    end
```

*Hình 5.2. Biểu đồ tuần tự luồng đăng nhập mật khẩu kèm 2FA OTP và Google OAuth.*

- **Diễn giải & Xử lý lỗi:** Với email không tồn tại, hệ thống vẫn thực hiện băm giả (`dummy_hash`) để thời gian phản hồi đồng nhất, tránh dò tìm tài khoản (`backend/app/api/auth_routes.py:106-112`). Đăng nhập sai hoặc nhập sai OTP quá 5 lần sẽ bị khóa tạm thời (HTTP `429` kèm tiêu đề `Retry-After`). Mã OTP được lưu dưới dạng HMAC-SHA256 và xóa ngay sau khi xác thực thành công hoặc quá 5 lần thử sai (`backend/app/auth/otp_store.py:42-77`).
- **Tệp liên quan:** `backend/app/api/auth_routes.py:91-136, 315-363, 381-456`, `backend/app/auth/security.py:93-121, 200-277`, `backend/app/auth/otp_store.py:21-77`.

---

## 5.3. Luồng tạo vị trí tuyển dụng (JD) từ văn bản hoặc tệp tin

- **Mục đích:** Tiếp nhận mô tả công việc từ văn bản dán trực tiếp hoặc tệp tin (PDF, DOCX, TXT, MD, ảnh), chuẩn hóa thành đối tượng `ParsedJob` và lưu vào bảng `jobs`.
- **Điều kiện đầu vào:** Người gọi có vai trò `admin` hoặc `recruiter` (`Depends(require_writer)`).

```mermaid
sequenceDiagram
    actor HR as Recruiter / Admin
    participant API as job_routes.py
    participant P as parser.py
    participant OCR as ocr.py (pypdfium2 + Vision)
    participant EX as extractor.py (OpenAI)
    participant DB as storage.py (jobs)

    HR->>API: POST /api/jobs hoặc POST /api/jobs/upload
    opt Tải lên tệp tin
        API->>P: extract_text(filename, content)
        alt Ảnh hoặc PDF không có lớp text
            P->>OCR: transcribe(content, mime_type)
            OCR-->>P: Văn bản đã OCR
        end
        P-->>API: raw_text
    end
    API->>EX: extract_job(raw_text) (bọc untrusted_document)
    EX-->>API: ParsedJob (JSON đã kiểm tra Pydantic)
    API->>DB: create_job(title, raw_text, parsed, owner_id)
    DB-->>API: JobOut
    API-->>HR: 200 OK (JobOut)
```

*Hình 5.3. Biểu đồ tuần tự luồng tạo vị trí tuyển dụng (JD).*

- **Diễn giải & Xử lý lỗi:** Tệp tải lên được đọc tối đa `max_bytes() + 1` để phát hiện vượt quá dung lượng mà không nạp toàn bộ tệp lớn vào bộ nhớ (trả HTTP `413`, `backend/app/api/job_routes.py:45-50`). Tệp rỗng hoặc định dạng không hỗ trợ trả HTTP `400`. PDF quét vượt quá `OCR_MAX_PDF_PAGES` (mặc định 10 trang) hoặc lỗi OpenAI được báo rõ qua HTTP `400` / `502`.
- **Tệp liên quan:** `backend/app/api/job_routes.py:29-61`, `backend/app/document/parser.py:41-92`, `backend/app/document/ocr.py:43-135`, `backend/app/document/extractor.py:189-195`.

---

## 5.4. Luồng tải lên và chấm điểm CV bất đồng bộ qua hàng đợi

- **Mục đích:** Cho phép người dùng nộp nhiều CV cùng lúc mà không bị treo/timeout yêu cầu HTTP, nhờ tách bước tiếp nhận và bước xử lý nặng (OCR, LLM, Embedding) qua bảng hàng đợi `upload_jobs`.
- **Điều kiện đầu vào:** Người dùng đã đăng nhập; vị trí tuyển dụng tồn tại.

```mermaid
sequenceDiagram
    actor U as Người dùng
    participant FE as Next.js UI
    participant API as candidate_routes.py
    participant Q as queue.py / upload_jobs
    participant W as Background Worker
    participant AI as parser / ocr / extractor / matcher / safety
    participant DB as storage.py (candidates)

    U->>FE: Kéo thả nhiều tệp CV
    FE->>API: POST /api/jobs/{id}/candidates
    loop Mỗi tệp CV
        API->>Q: enqueue() (queued hoặc failed ngay nếu lỗi file)
    end
    API-->>FE: 202 Accepted (danh sách UploadJobOut)

    par Worker nền xử lý song song
        W->>Q: claim() (SELECT ... FOR UPDATE SKIP LOCKED)
        W->>AI: extract_text -> extract_cv -> match_cv_to_job -> detect_injection
        W->>DB: add_candidate(parsed, match)
        W->>Q: _finish(status='done', content=NULL)
    and Giao diện cập nhật trạng thái
        FE->>API: Polling GET /api/jobs/{id}/uploads
        API-->>FE: Trạng thái queued / processing / done / failed
    end
```

*Hình 5.4. Biểu đồ tuần tự luồng tải lên và chấm điểm CV bất đồng bộ.*

- **Diễn giải & Xử lý lỗi:** Tệp sai định dạng, rỗng hoặc vượt 15 MB bị đánh dấu `failed` ngay lúc `enqueue` (`backend/app/job/queue.py:85-96`). Trong quá trình xử lý, các lỗi tạm thời (mạng/OpenAI) được tự động đưa về `queued` để thử lại tối đa `UPLOAD_MAX_ATTEMPTS=2` lần; các lỗi vĩnh viễn (`UnsupportedFileType`, `ValueError`, `ValidationError`, `ForeignKeyViolation`) bị kết thúc `failed` ngay lập tức (`backend/app/job/queue.py:32, 195-215`). Worker nền định kỳ gọi `recover_stale()` để khôi phục các tác vụ `processing` bị treo quá 600 giây và `purge_finished()` để dọn bản ghi cũ quá 7 ngày (`backend/app/job/queue.py:229-231`).
- **Tệp liên quan:** `backend/app/api/candidate_routes.py:36-107`, `backend/app/job/queue.py:85-243`, `backend/app/matching/matcher.py:106-165`, `backend/app/matching/safety.py:60-124`.

---

## 5.5. Luồng điều chỉnh trọng số Hybrid và tái xếp hạng hàng loạt

- **Mục đích:** Cho phép nhà tuyển dụng thay đổi tỷ lệ phần trăm giữa điểm ngữ nghĩa (`embedding_weight`) và điểm đánh giá AI (`100 - embedding_weight`) cho một vị trí và xếp hạng lại ngay lập tức toàn bộ ứng viên.
- **Điều kiện đầu vào:** Người gọi là `admin` hoặc chủ vị trí (`recruiter`); `0 <= embedding_weight <= 100`.

```mermaid
sequenceDiagram
    actor HR as Chủ job / Admin
    participant API as job_routes.py
    participant DB as storage.py (PostgreSQL)
    participant M as matcher.py
    participant AL as audit.py

    HR->>API: PATCH /api/jobs/{id}/weights
    API->>DB: update_job_weights(job_id, new_w)
    DB->>DB: UPDATE jobs SET embedding_weight = new_w
    DB->>DB: SELECT candidates ... FOR UPDATE
    loop Tính trong bộ nhớ
        DB->>M: recompute_match_score(match, new_w)
    end
    DB->>DB: Batch UPDATE bằng UNNEST(ids, match_payloads)
    DB-->>API: (updated_job, updated_candidates đã sắp giảm dần)
    API->>AL: audit.record("job.weights_change")
    API-->>HR: 200 OK (UpdateJobWeightsResponse)
```

*Hình 5.5. Biểu đồ tuần tự luồng điều chỉnh trọng số Hybrid và tái xếp hạng.*

- **Diễn giải & Xử lý lỗi:** Toàn bộ việc cập nhật trọng số và tính lại điểm diễn ra trong một giao dịch nguyên tử. Việc sử dụng `UNNEST` giúp tránh bài toán N+1 câu lệnh `UPDATE` khi vị trí có nhiều hồ sơ (`backend/app/job/storage.py:217-225`). Giá trị ngoài `[0, 100]` trả HTTP `400`; người không có quyền trả HTTP `403`.
- **Tệp liên quan:** `backend/app/api/job_routes.py:92-126`, `backend/app/job/storage.py:194-237`, `backend/app/matching/matcher.py:90-97`.

---

## 5.6. Luồng sàng lọc nhanh tự động và gửi email thông báo bán tự động

- **Mục đích:** Tự động chuyển trạng thái các hồ sơ `new` sang `shortlisted` hoặc `rejected` theo ngưỡng điểm do HR thiết lập, đồng thời gửi email thông báo hàng loạt một cách an toàn (chống gửi trùng và mặc định loại trừ hồ sơ có cảnh báo AI).
- **Điều kiện đầu vào:** Người gọi là chủ job hoặc `admin`; nếu bật gửi email thì phải cấu hình SMTP hoặc Resend API.

```mermaid
sequenceDiagram
    actor HR as Chủ job / Admin
    participant API as candidate_routes.py
    participant DB as storage.py (PostgreSQL)
    participant Pool as ThreadPoolExecutor
    participant Mail as mailer.py
    participant AL as audit.py

    HR->>API: POST /api/jobs/{id}/candidates/auto-triage
    API->>DB: auto_triage_candidates() (1 câu UPDATE CASE WHEN)
    DB-->>API: shortlisted_ids, rejected_ids, candidates
    opt notify_shortlist hoặc notify_reject
        API->>API: Lọc ứng viên: bỏ thiếu email, bỏ đã gửi cùng trạng thái, bỏ hồ sơ có warning (nếu không chọn tay)
        API->>Pool: Gửi song song (4 luồng nếu > 3 email)
        Pool->>Mail: send_candidate_status_email()
        API->>DB: mark_candidates_notified() (Batch UPDATE UNNEST)
    end
    API->>AL: audit.record("candidate.auto_triage")
    API-->>HR: 200 OK (AutoTriageResponse + email_failures)
```

*Hình 5.6. Biểu đồ tuần tự luồng sàng lọc nhanh và gửi email bán tự động.*

- **Diễn giải & Xử lý lỗi:** Nếu ngưỡng Từ chối lớn hơn ngưỡng Shortlist, API từ chối với HTTP `400`. Lỗi gửi email tới một hộp thư cụ thể không làm hỏng toàn bộ đợt gửi: ứng viên lỗi được ghi nhận vào mảng `email_failures` để HR kiểm tra lại (`backend/app/api/candidate_routes.py:255-269`).
- **Tệp liên quan:** `backend/app/api/candidate_routes.py:149-310`, `backend/app/job/storage.py:372-454`, `backend/app/core/mailer.py:157-203`.

---

## 5.7. Luồng cập nhật hồ sơ, sinh câu hỏi phỏng vấn và xuất CSV

- **Mục đích:** Hỗ trợ HR cập nhật vòng đời từng ứng viên (`new` → `shortlisted` → `interview` → `hired`/`rejected`), lưu ghi chú nội bộ, sinh bộ câu hỏi phỏng vấn cá nhân hóa bằng LLM và xuất bảng xếp hạng ra tệp CSV.
- **Điều kiện đầu vào:** Người gọi là chủ job hoặc `admin`.

```mermaid
sequenceDiagram
    actor HR as Chủ job / Admin
    participant API as candidate_routes.py
    participant IV as interview.py (OpenAI)
    participant EXP as exporter.py
    participant DB as storage.py (PostgreSQL)
    participant Mail as mailer.py

    alt Cập nhật trạng thái / ghi chú
        HR->>API: PATCH /api/candidates/{id}
        API->>DB: update_candidate(status, recruiter_note)
        opt notify_email = true
            API->>Mail: send_candidate_status_email()
            API->>DB: mark_candidates_notified()
        end
        API-->>HR: 200 OK (CandidateOut)
    else Sinh câu hỏi phỏng vấn
        HR->>API: POST /api/candidates/{id}/interview-guide
        API->>IV: generate_interview_guide(cv, job, match)
        IV-->>API: InterviewGuide (5-8 câu hỏi)
        API->>DB: save_candidate_interview_guide()
        API-->>HR: 200 OK (CandidateOut)
    else Xuất CSV xếp hạng
        HR->>API: GET /api/jobs/{id}/candidates/export?status=...
        API->>DB: list_candidates(job_id)
        API->>EXP: build_candidates_csv() (UTF-8 BOM, chống Formula Injection)
        API-->>HR: 200 OK (text/csv attachment)
    end
```

*Hình 5.7. Biểu đồ tuần tự luồng cập nhật hồ sơ, sinh câu hỏi phỏng vấn và xuất CSV.*

- **Diễn giải & Xử lý lỗi:** Khi gửi email đơn lẻ, nếu máy chủ email lỗi, trạng thái mới vẫn được lưu và API trả HTTP `503` kèm thông báo rõ ràng (`backend/app/api/candidate_routes.py:349-358`). Trong tệp CSV, thứ hạng (`Hạng`) luôn được tính trên toàn bộ danh sách ứng viên trước khi lọc theo `status`, đồng thời thêm nháy đơn trước các giá trị bắt đầu bằng `=`, `+`, `-`, `@` hoặc số điện thoại bắt đầu bằng `0` (`backend/app/candidate/exporter.py:52-104`).
- **Tệp liên quan:** `backend/app/api/candidate_routes.py:126-146, 313-410`, `backend/app/candidate/interview.py:44-80`, `backend/app/candidate/exporter.py:72-134`.
