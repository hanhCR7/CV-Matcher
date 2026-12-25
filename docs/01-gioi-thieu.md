# CHƯƠNG 1. GIỚI THIỆU

## 1.1. Bối cảnh và bài toán sàng lọc hồ sơ ứng viên

Trong quy trình tuyển dụng nhân sự hiện đại, bước sàng lọc sơ bộ hồ sơ ứng viên (*Curriculum Vitae* — CV) đối chiếu với bản mô tả công việc (*Job Description* — JD) là khâu tiêu tốn nhiều thời gian và dễ phát sinh sai lệch chủ quan nhất. Hồ sơ đầu vào trong thực tế không tuân theo một khuôn mẫu duy nhất: ứng viên có thể nộp tài liệu định dạng PDF có lớp văn bản, tài liệu Microsoft Word (DOCX), văn bản thuần (TXT/MD), thậm chí là ảnh chụp hoặc PDF dạng quét không có lớp văn bản (`backend/app/document/parser.py:16-24`). Đồng thời, nội dung CV và JD tại thị trường tuyển dụng Việt Nam thường được trình bày song ngữ Việt – Anh, sử dụng nhiều cách diễn đạt đồng nghĩa cho cùng một kỹ năng (ví dụ `ReactJS` so với `React`, `backend/app/document/extractor.py:139`).

Nếu chỉ dựa vào phương pháp khớp từ khóa chính xác (*exact keyword matching*), hệ thống dễ bỏ sót các ứng viên phù hợp nhưng dùng thuật ngữ khác với JD. Ngược lại, nếu chỉ dựa vào độ tương đồng ngữ nghĩa (*semantic similarity*) từ mô hình nhúng (*embedding*), kết quả khó đánh giá được chiều sâu kinh nghiệm thực tế, mức độ phù hợp về thâm niên (*seniority*), hoặc các dấu hiệu rủi ro như khoảng trống nghề nghiệp (*career gap*) (`backend/app/matching/matcher.py:4-9`). Hơn nữa, việc ứng dụng mô hình ngôn ngữ lớn (*Large Language Model* — LLM) [2] vào chấm điểm tự động còn đặt ra thách thức an toàn thông tin đặc thù: ứng viên có thể chèn các chỉ dẫn ẩn nhằm thao túng kết quả đánh giá (*Prompt Injection*, được xếp hạng rủi ro OWASP LLM01:2025 [3]).

Từ những vấn đề nêu trên, bài toán đặt ra là xây dựng một hệ thống web hoàn chỉnh có khả năng tiếp nhận đa định dạng tài liệu (kể cả ảnh và PDF quét), chuẩn hóa dữ liệu song ngữ Việt – Anh, chấm điểm ứng viên một cách minh bạch theo hướng lai (*hybrid*), bảo vệ quy trình đánh giá trước tấn công thao túng, đồng thời đáp ứng quy trình nghiệp vụ tuyển dụng thực tế từ sàng lọc đến phỏng vấn và thông báo kết quả.

## 1.2. Mục tiêu đề tài

Hệ thống **CV-JD Matcher** được xây dựng nhằm giải quyết các mục tiêu cụ thể sau:

1. **Tự động hóa trích xuất và chuẩn hóa dữ liệu tuyển dụng song ngữ:** Cho phép đọc văn bản từ các định dạng `.pdf`, `.docx`, `.txt`, `.md` và ảnh `.png`, `.jpg`, `.jpeg`, `.webp` (có tích hợp nhận dạng ký tự quang học — *Optical Character Recognition*, OCR cho ảnh và PDF quét), sau đó chuyển đổi thành cấu trúc JSON chuẩn hóa (`ParsedJob`, `ParsedCV`) bằng OpenAI (`backend/app/document/parser.py:16-24`, `backend/app/document/ocr.py:1-140`, `backend/app/document/extractor.py:133-199`).
2. **Đánh giá mức độ phù hợp theo phương pháp lai (Hybrid Matching):** Kết hợp điểm tương đồng ngữ nghĩa đa ngôn ngữ từ mô hình `paraphrase-multilingual-MiniLM-L12-v2` với điểm đánh giá tổng thể và giải thích ngôn ngữ tự nhiên từ LLM, theo công thức `final_score = w * embedding_score + (1 - w) * llm_score` với trọng số mặc định `w = 0.4` và cho phép tùy chỉnh theo từng vị trí (`backend/app/matching/embeddings.py:21`, `backend/app/matching/matcher.py:10-22`, `backend/app/api/job_routes.py:92-126`).
3. **Đảm bảo tính an toàn và minh bạch của kết quả AI:** Tích hợp cơ chế phòng chống *Prompt Injection* qua việc làm sạch ký tự ẩn, bọc dữ liệu không tin cậy trong thẻ `<untrusted_document>`, dò tìm mẫu câu tấn công và cảnh báo khi điểm Embedding và LLM chênh lệch từ 35 điểm trở lên (`backend/app/matching/safety.py:17-124`).
4. **Hỗ trợ trọn vẹn quy trình nghiệp vụ tuyển dụng:** Cung cấp hàng đợi xử lý CV bất đồng bộ không làm nghẽn yêu cầu người dùng (`backend/app/job/queue.py:1-10`), công cụ sàng lọc nhanh theo ngưỡng (*auto-triage*), gửi email thông báo bán tự động, sinh bộ câu hỏi phỏng vấn cá nhân hóa (`backend/app/candidate/interview.py:1-80`), và xuất báo cáo CSV tương thích Microsoft Excel tiếng Việt (`backend/app/candidate/exporter.py:1-134`).
5. **Phân quyền và kiểm soát truy cập chặt chẽ:** Hỗ trợ ba vai trò (`admin`, `recruiter`, `viewer`), xác thực bằng cookie `HttpOnly` chống XSS, cơ chế *double-submit* CSRF, xác thực hai yếu tố (2FA) bằng mã OTP qua email, đăng nhập Google OAuth và nhật ký kiểm toán (*audit log*) lưu trữ trên PostgreSQL (`backend/app/core/permissions.py:1-74`, `backend/app/auth/security.py:1-130`, `backend/app/core/audit.py:1-76`).

## 1.3. Đối tượng sử dụng và phạm vi nghiên cứu

### 1.3.1. Đối tượng sử dụng

Hệ thống hướng tới ba nhóm người dùng tương ứng với ba vai trò phân quyền được định nghĩa trong cơ sở dữ liệu (`backend/app/job/storage.py:29`) và lớp phân quyền (`backend/app/core/permissions.py:42-74`):

- **Quản trị viên (`admin`):** Thiết lập hệ thống lần đầu, quản lý tài khoản người dùng, duyệt yêu cầu nâng quyền nhà tuyển dụng, theo dõi nhật ký hoạt động (`audit_logs`) và có toàn quyền quản lý đối với mọi vị trí tuyển dụng và hồ sơ ứng viên.
- **Nhà tuyển dụng (`recruiter`):** Tạo và quản lý các vị trí tuyển dụng (JD) do mình sở hữu, điều chỉnh trọng số chấm điểm Hybrid, xem và đánh giá toàn bộ CV nộp vào vị trí của mình, thực hiện phân loại tự động, gửi email thông báo, sinh bộ câu hỏi phỏng vấn và xuất file CSV xếp hạng.
- **Ứng viên / Người xem (`viewer`):** Là vai trò mặc định khi tự đăng ký tài khoản (`backend/app/api/auth_routes.py:181`), được phép xem danh sách vị trí tuyển dụng, nộp CV vào một vị trí, theo dõi kết quả chấm điểm của chính mình (không nhìn thấy ghi chú nội bộ hay bộ câu hỏi phỏng vấn của nhà tuyển dụng, `backend/app/api/candidate_routes.py:121-123`), và gửi yêu cầu xin nâng quyền lên vai trò `recruiter`.

### 1.3.2. Phạm vi hệ thống

Về mặt kỹ thuật, báo cáo tập trung phân tích phiên bản mã nguồn hiện hành tại kho lưu trữ `cv-jd-matcher`, bao gồm ứng dụng máy chủ FastAPI (`backend/app/`), ứng dụng giao diện Next.js 16 (`frontend/src/`), cơ sở dữ liệu PostgreSQL 16 cùng các bản di chuyển lược đồ Alembic (`backend/migrations/versions/`), cấu hình đóng gói Docker Compose (`docker-compose.yml`), quy trình CI (`.github/workflows/ci.yml`), bộ kiểm thử tự động (`backend/tests/`) và công cụ đánh giá mô hình (`backend/eval/`).

Báo cáo **không** bao gồm việc huấn luyện lại mô hình ngôn ngữ lớn từ đầu, không triển khai hệ thống gửi nhận tin nhắn thời gian thực hay tích hợp cổng thông tin tuyển dụng bên thứ ba (như LinkedIn, VietnamWorks). Các chức năng phụ thuộc dịch vụ ngoài (OpenAI API, Google OAuth, máy chủ email Resend/SMTP) được phân tích trên cơ sở mã tích hợp và cơ chế xử lý lỗi có sẵn trong hệ thống.

## 1.4. Bố cục báo cáo

Ngoài Phần mở đầu, Tài liệu tham khảo và Phụ lục, nội dung chính của báo cáo được tổ chức thành 7 chương:

- **Chương 1 (Giới thiệu):** Trình bày bối cảnh bài toán, mục tiêu đề tài, đối tượng sử dụng và phạm vi nghiên cứu.
- **Chương 2 (Cơ sở lý thuyết và công nghệ):** Phân tích từng công nghệ được lựa chọn trong dự án, vai trò cụ thể và so sánh ngắn gọn với các giải pháp thay thế.
- **Chương 3 (Phân tích yêu cầu):** Xác định tác nhân, yêu cầu chức năng, yêu cầu phi chức năng, sơ đồ Use Case và đặc tả chi tiết từng Use Case.
- **Chương 4 (Thiết kế hệ thống):** Mô tả kiến trúc tổng thể, cấu trúc thư mục, từng module Backend/Frontend, sơ đồ ERD, cấu trúc 6 bảng dữ liệu, danh sách REST API và các quyết định thiết kế trọng tâm.
- **Chương 5 (Luồng hoạt động):** Minh họa bằng biểu đồ tuần tự (*sequence diagram*) và diễn giải chi tiết 7 luồng nghiệp vụ cốt lõi cùng cơ chế xử lý lỗi.
- **Chương 6 (Triển khai và kiểm thử):** Hướng dẫn cài đặt, cấu hình, triển khai bằng Docker Compose, quy trình CI, kết quả kiểm thử tự động thực tế và kết quả đánh giá bộ chấm điểm Hybrid.
- **Chương 7 (Đánh giá và kết luận):** Tổng kết kết quả đạt được, phân tích bảo mật, hiệu năng, độ tin cậy, hạn chế hiện tại và định hướng phát triển tiếp theo.
