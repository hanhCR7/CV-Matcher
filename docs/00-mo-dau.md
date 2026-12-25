# PHẦN MỞ ĐẦU

## Tóm tắt

Báo cáo này trình bày quá trình phân tích, thiết kế, triển khai và đánh giá hệ thống **CV-JD Matcher** — ứng dụng web hỗ trợ sàng lọc hồ sơ ứng viên (*Curriculum Vitae* — CV) theo mô tả công việc (*Job Description* — JD) dựa trên phương pháp đối chiếu ngữ nghĩa lai (*Hybrid Matching*). Hệ thống kết hợp độ tương đồng ngữ nghĩa đa ngôn ngữ từ mô hình nhúng câu `paraphrase-multilingual-MiniLM-L12-v2` với đánh giá tổng thể từ mô hình ngôn ngữ lớn (*Large Language Model* — LLM) của OpenAI, sử dụng trọng số mặc định 40% ngữ nghĩa và 60% đánh giá AI, đồng thời cho phép điều chỉnh linh hoạt theo từng vị trí.

Kiến trúc hệ thống tách biệt giữa giao diện **Next.js 16** (React 19, TypeScript, Tailwind CSS 4) và máy chủ **FastAPI** kết nối **PostgreSQL 16** cùng trình quản lý lược đồ **Alembic**. Hệ thống hỗ trợ đọc tệp PDF, DOCX, TXT, MD và ảnh quét thông qua nhận dạng ký tự quang học (OCR), xử lý bất đồng bộ bằng hàng đợi trên bảng `upload_jobs`, xác thực cookie `HttpOnly` kết hợp chống CSRF và 2FA OTP, cùng ba lớp phòng chống *Prompt Injection*.

Trên tập kiểm chuẩn gồm 30 cặp CV–JD có nhãn, cấu hình lai mặc định đạt hệ số tương quan hạng Spearman `0.894`, `AUC fit/nofit = 1.000` và `AUC maybe/nofit = 0.958`; bộ kiểm thử phía máy chủ đạt `137` ca kiểm thử vượt qua trong môi trường không kết nối PostgreSQL (`83` ca tích hợp yêu cầu chạy kèm container cơ sở dữ liệu). Hạn chế chính hiện tại gồm quy mô tập đánh giá nhỏ, chưa đo định lượng hiệu quả bộ lọc *Prompt Injection*, và việc gửi nội dung CV tới API bên thứ ba xuyên biên giới cần tuân thủ quy định bảo vệ dữ liệu cá nhân.

**Từ khóa:** đối chiếu CV–JD; học máy lai; *sentence embedding*; mô hình ngôn ngữ lớn; FastAPI; Next.js; PostgreSQL; hàng đợi bất đồng bộ; OCR; *prompt injection*.

---

## Mục lục

- **Phần mở đầu**
  - Tóm tắt
  - Mục lục
  - Danh mục hình vẽ
  - Danh mục bảng biểu
  - Danh mục từ viết tắt
- **Chương 1. Giới thiệu**
  - 1.1. Bối cảnh và bài toán sàng lọc hồ sơ ứng viên
  - 1.2. Mục tiêu đề tài
  - 1.3. Đối tượng sử dụng và phạm vi nghiên cứu
  - 1.4. Bố cục báo cáo
- **Chương 2. Cơ sở lý thuyết và công nghệ**
  - 2.1. Đối chiếu ngữ nghĩa lai (Embedding đa ngôn ngữ và LLM)
  - 2.2. Kiến trúc Web Full-stack
  - 2.3. Lưu trữ dữ liệu và hàng đợi trên PostgreSQL 16
  - 2.4. Trích xuất văn bản và OCR cho tài liệu tuyển dụng
  - 2.5. Bảo mật ứng dụng và phòng chống Prompt Injection
  - 2.6. So sánh ngắn gọn với các giải pháp công nghệ thay thế
  - 2.7. Khảo sát hệ thống và hướng tiếp cận liên quan
- **Chương 3. Phân tích yêu cầu**
  - 3.1. Các tác nhân hệ thống
  - 3.2. Yêu cầu chức năng và phi chức năng
  - 3.3. Sơ đồ Use Case
  - 3.4. Đặc tả chi tiết từng Use Case
  - 3.5. Sơ đồ tuần tự cho các kịch bản trọng tâm
- **Chương 4. Thiết kế hệ thống**
  - 4.1. Kiến trúc tổng thể và cấu trúc thư mục
  - 4.2. Thiết kế các module Backend và Frontend
  - 4.3. Thiết kế cơ sở dữ liệu (sơ đồ ERD và mô tả bảng)
  - 4.4. Thiết kế giao diện lập trình ứng dụng (REST API)
  - 4.5. Phân tích các quyết định thiết kế chính
  - 4.6. Bảo vệ dữ liệu cá nhân và tuân thủ pháp lý
- **Chương 5. Luồng hoạt động**
  - 5.1. Luồng thiết lập quản trị viên đầu tiên, đăng ký và xác minh email
  - 5.2. Luồng đăng nhập mật khẩu kết hợp 2FA OTP và Google OAuth
  - 5.3. Luồng tạo vị trí tuyển dụng (JD) từ văn bản hoặc tệp tin
  - 5.4. Luồng tải lên và chấm điểm CV bất đồng bộ qua hàng đợi
  - 5.5. Luồng điều chỉnh trọng số Hybrid và tái xếp hạng hàng loạt
  - 5.6. Luồng sàng lọc nhanh tự động và gửi email thông báo bán tự động
  - 5.7. Luồng cập nhật hồ sơ, sinh câu hỏi phỏng vấn và xuất CSV
- **Chương 6. Triển khai và kiểm thử**
  - 6.1. Yêu cầu môi trường và cấu hình hệ thống
  - 6.2. Triển khai phát triển cục bộ và Docker Compose
  - 6.3. Quy trình tích hợp liên tục (CI) và chuyển đổi dữ liệu từ SQLite
  - 6.4. Kiểm thử tự động hiện có và kết quả thực thi
  - 6.5. Đánh giá bộ chấm điểm Hybrid trên tập dữ liệu có nhãn
- **Chương 7. Đánh giá và kết luận**
  - 7.1. Kết quả đạt được
  - 7.2. Đánh giá bảo mật, hiệu năng và độ tin cậy
  - 7.3. Hạn chế hiện tại và hướng phát triển
- **Tài liệu tham khảo và Phụ lục**
  - Tài liệu tham khảo (chuẩn IEEE)
  - Phụ lục A: Danh mục biến môi trường
  - Phụ lục B: Danh mục lệnh `Makefile`
  - Phụ lục C: Danh mục mã sự kiện Audit Log

---

## Danh mục hình vẽ

| Số hiệu | Tên hình | Chương |
|---|---|---|
| Hình 3.1 | Sơ đồ Use Case tổng thể của hệ thống CV-JD Matcher | Chương 3 |
| Hình 3.2 | Sơ đồ Use Case chi tiết — Phân hệ Xác thực, Tài khoản và Phân quyền | Chương 3 |
| Hình 3.3 | Sơ đồ Use Case chi tiết — Phân hệ Tuyển dụng, Đối chiếu CV–JD và Báo cáo | Chương 3 |
| Hình 3.4 | Sơ đồ tuần tự cho UC-01: Thiết lập Admin đầu tiên | Chương 3 |
| Hình 3.5 | Sơ đồ tuần tự cho UC-02: Đăng ký & Xác minh email | Chương 3 |
| Hình 3.6 | Sơ đồ tuần tự cho UC-03: Đăng nhập mật khẩu kèm 2FA OTP | Chương 3 |
| Hình 3.7 | Sơ đồ tuần tự cho UC-04: Quên & Đổi mật khẩu | Chương 3 |
| Hình 3.8 | Sơ đồ tuần tự cho UC-05: Xin nâng quyền Recruiter | Chương 3 |
| Hình 3.9 | Sơ đồ tuần tự cho UC-06: Xem vị trí & Nộp CV | Chương 3 |
| Hình 3.10 | Sơ đồ tuần tự cho UC-07: Xem kết quả & Xóa CV cá nhân | Chương 3 |
| Hình 3.11 | Sơ đồ tuần tự cho UC-08: Tạo & Quản lý vị trí JD | Chương 3 |
| Hình 3.12 | Sơ đồ tuần tự cho UC-09: Điều chỉnh trọng số Hybrid | Chương 3 |
| Hình 3.13 | Sơ đồ tuần tự cho UC-10: Sàng lọc nhanh & Gửi email hàng loạt | Chương 3 |
| Hình 3.14 | Sơ đồ tuần tự cho UC-11: Cập nhật trạng thái, Ghi chú & Gửi email đơn lẻ | Chương 3 |
| Hình 3.15 | Sơ đồ tuần tự cho UC-12: Sinh bộ câu hỏi phỏng vấn | Chương 3 |
| Hình 3.16 | Sơ đồ tuần tự cho UC-13: Xuất báo cáo CSV | Chương 3 |
| Hình 3.17 | Sơ đồ tuần tự cho UC-14: Quản lý người dùng & Duyệt quyền | Chương 3 |
| Hình 3.18 | Sơ đồ tuần tự cho UC-15: Xem nhật ký Audit Log | Chương 3 |
| Hình 4.1 | Sơ đồ kiến trúc tổng thể hệ thống CV-JD Matcher | Chương 4 |
| Hình 4.2 | Sơ đồ thực thể – liên kết (ERD) cơ sở dữ liệu PostgreSQL | Chương 4 |
| Hình 5.1 | Biểu đồ tuần tự luồng thiết lập quản trị viên, đăng ký và xác minh email | Chương 5 |
| Hình 5.2 | Biểu đồ tuần tự luồng đăng nhập mật khẩu kèm 2FA OTP và Google OAuth | Chương 5 |
| Hình 5.3 | Biểu đồ tuần tự luồng tạo vị trí tuyển dụng (JD) | Chương 5 |
| Hình 5.4 | Biểu đồ tuần tự luồng tải lên và chấm điểm CV bất đồng bộ | Chương 5 |
| Hình 5.5 | Biểu đồ tuần tự luồng điều chỉnh trọng số Hybrid và tái xếp hạng | Chương 5 |
| Hình 5.6 | Biểu đồ tuần tự luồng sàng lọc nhanh và gửi email bán tự động | Chương 5 |
| Hình 5.7 | Biểu đồ tuần tự luồng cập nhật hồ sơ, sinh câu hỏi phỏng vấn và xuất CSV | Chương 5 |

---

## Danh mục bảng biểu

| Số hiệu | Tên bảng | Chương |
|---|---|---|
| Bảng 2.1 | So sánh các công nghệ chính được sử dụng với phương án thay thế | Chương 2 |
| Bảng 3.1 | Danh sách các tác nhân tương tác với hệ thống | Chương 3 |
| Bảng 3.2 | Danh sách yêu cầu chức năng (FR) của hệ thống | Chương 3 |
| Bảng 3.3 | Danh sách yêu cầu phi chức năng (NFR) của hệ thống | Chương 3 |
| Bảng 3.4 | Đặc tả tóm tắt các Use Case chính | Chương 3 |
| Bảng 4.1 | Phân chia module và trách nhiệm phía Backend | Chương 4 |
| Bảng 4.2 | Phân chia cấu trúc thư mục và trách nhiệm phía Frontend | Chương 4 |
| Bảng 4.3 | Mô tả chi tiết các bảng cơ sở dữ liệu PostgreSQL | Chương 4 |
| Bảng 4.4 | Danh sách các endpoint REST API của hệ thống | Chương 4 |
| Bảng 4.5 | Phân tích các quyết định thiết kế trọng tâm | Chương 4 |
| Bảng 6.1 | Thống kê các bộ kiểm thử tự động phía Backend | Chương 6 |
| Bảng 6.2 | Kết quả chạy kiểm thử tự động phía Backend | Chương 6 |
| Bảng 6.3 | Kết quả đánh giá bộ chấm điểm Hybrid trên tập `dataset.json` | Chương 6 |
| Bảng 7.1 | Đối chiếu mục tiêu đề tài với bằng chứng kiểm chứng thực tế | Chương 7 |
| Bảng A.1 | Tổng hợp các biến môi trường cấu hình hệ thống | Phụ lục A |
| Bảng B.1 | Danh mục các lệnh tự động hóa trong `Makefile` | Phụ lục B |
| Bảng C.1 | Danh mục các mã sự kiện nhật ký kiểm toán (`audit_logs`) | Phụ lục C |

---

## Danh mục từ viết tắt

| Từ viết tắt | Tiếng Anh đầy đủ | Giải nghĩa tiếng Việt |
|---|---|---|
| 2FA | Two-Factor Authentication | Xác thực hai yếu tố |
| AI | Artificial Intelligence | Trí tuệ nhân tạo |
| API | Application Programming Interface | Giao diện lập trình ứng dụng |
| ASGI | Asynchronous Server Gateway Interface | Chuẩn giao tiếp máy chủ web bất đồng bộ cho Python |
| AUC | Area Under the ROC Curve | Diện tích dưới đường cong ROC, đo khả năng phân biệt cặp mẫu |
| BOM | Byte Order Mark | Ký hiệu đánh dấu thứ tự byte (giúp Excel nhận diện đúng UTF-8 tiếng Việt) |
| CI | Continuous Integration | Tích hợp liên tục |
| CORS | Cross-Origin Resource Sharing | Chia sẻ tài nguyên khác nguồn gốc |
| CSRF | Cross-Site Request Forgery | Tấn công giả mạo yêu cầu liên trang |
| CSV | Comma-Separated Values | Định dạng tệp văn bản dữ liệu phân tách bằng dấu phẩy |
| CV | Curriculum Vitae | Hồ sơ năng lực / sơ yếu lý lịch ứng viên |
| ERD | Entity-Relationship Diagram | Sơ đồ thực thể – liên kết |
| FR | Functional Requirement | Yêu cầu chức năng |
| HMAC | Hash-based Message Authentication Code | Mã xác thực thông điệp dựa trên hàm băm |
| HR | Human Resources | Bộ phận nhân sự / tuyển dụng |
| HTTP | Hypertext Transfer Protocol | Giao thức truyền tải siêu văn bản |
| JD | Job Description | Bản mô tả công việc |
| JSON / JSONB | JavaScript Object Notation / Binary JSON | Định dạng trao đổi dữ liệu có cấu trúc / dạng nhị phân tối ưu trong PostgreSQL |
| JWT | JSON Web Token | Mã thông báo xác thực có chữ ký số theo chuẩn RFC 7519 |
| LLM | Large Language Model | Mô hình ngôn ngữ lớn |
| MVCC | Multi-Version Concurrency Control | Cơ chế kiểm soát đồng thời đa phiên bản của PostgreSQL |
| NFR | Non-Functional Requirement | Yêu cầu phi chức năng |
| NLP | Natural Language Processing | Xử lý ngôn ngữ tự nhiên |
| OAuth | Open Authorization | Giao thức ủy quyền mở (dùng cho đăng nhập Google) |
| OCR | Optical Character Recognition | Nhận dạng ký tự quang học |
| OTP | One-Time Password | Mật khẩu dùng một lần |
| RAM | Random Access Memory | Bộ nhớ truy cập ngẫu nhiên |
| RBAC | Role-Based Access Control | Kiểm soát truy cập dựa trên vai trò |
| REST | Representational State Transfer | Kiến trúc thiết kế API trên nền HTTP |
| SMTP | Simple Mail Transfer Protocol | Giao thức truyền tải thư điện tử |
| SQL | Structured Query Language | Ngôn ngữ truy vấn có cấu trúc |
| TLS / HTTPS | Transport Layer Security / HTTP Secure | Giao thức mã hóa đường truyền bảo mật |
| UI | User Interface | Giao diện người dùng |
| XSS | Cross-Site Scripting | Tấn công chèn mã kịch bản liên trang |
