# CHƯƠNG 2. CƠ SỞ LÝ THUYẾT VÀ CÔNG NGHỆ

Chương này trình bày cơ sở lý thuyết và các công nghệ cốt lõi được sử dụng trong hệ thống **CV-JD Matcher**, làm rõ vai trò cụ thể của từng thành phần trong mã nguồn cũng như lý do lựa chọn thông qua việc so sánh ngắn gọn với các phương án thay thế.

---

## 2.1. Đối chiếu ngữ nghĩa lai (Hybrid Matching)

Trong bài toán xử lý ngôn ngữ tự nhiên (*Natural Language Processing* — NLP) cho tuyển dụng, việc chỉ dùng một mô hình đơn lẻ thường gặp hạn chế rõ rệt. Hệ thống áp dụng kiến trúc **đối chiếu lai (*Hybrid Matching*)** kết hợp hai nguồn tín hiệu bổ trợ lẫn nhau (`backend/app/matching/matcher.py:1-15`):

1. **Nhúng câu đa ngôn ngữ (*Multilingual Sentence Embedding*):** Dựa trên kiến trúc Sentence-BERT [1], hệ thống sử dụng thư viện `sentence-transformers==3.1.1` (`backend/requirements.txt:11`) với mô hình `paraphrase-multilingual-MiniLM-L12-v2` (`backend/app/matching/embeddings.py:21`). Mô hình này ánh xạ văn bản tiếng Việt và tiếng Anh vào cùng một không gian vector chuẩn hóa (*normalized embedding space*). Độ tương đồng giữa hai vector $a$ và $b$ được tính bằng **độ tương đồng cô-sin (*cosine similarity*)**:

   $$\text{cosine}(a, b) = \frac{a \cdot b}{\|a\|\,\|b\|}$$

   Vì miền giá trị cô-sin là $[-1, 1]$, hệ thống quy đổi tuyến tính về thang điểm $[0, 100]$ bằng công thức $(\text{cosine} + 1) / 2 \times 100$ (`backend/app/matching/embeddings.py:55-63`). Đối với kỹ năng bắt buộc, mỗi kỹ năng trong JD được so khớp mờ (*fuzzy semantic matching*) với danh sách kỹ năng trong CV; một kỹ năng được xem là đã khớp nếu độ tương đồng cô-sin tốt nhất đạt ngưỡng `SKILL_MATCH_THRESHOLD = 0.62` (ngưỡng khởi tạo nhằm cân bằng giữa việc nhận diện từ đồng nghĩa như `ReactJS`/`React` và tránh ghép nhầm kỹ năng khác domain, có thể hiệu chỉnh lại qua `eval.run_eval`). Điểm thành phần `embedding_score` được kết hợp theo tỷ lệ 60% điểm khớp kỹ năng bắt buộc và 40% điểm tương đồng tổng thể (`backend/app/matching/matcher.py:118-121`), do yêu cầu kỹ năng bắt buộc thường có trọng lượng sàng lọc cao hơn mô tả chung. Nếu mô hình nhúng không thể tải được, hệ thống tự động suy giảm mềm (*graceful fallback*) về so khớp chuỗi không phân biệt hoa/thường (`backend/app/matching/embeddings.py:76-82`).

2. **Đánh giá ngữ cảnh bằng mô hình ngôn ngữ lớn (LLM):** Dựa trên khả năng hiểu và suy luận ngữ cảnh của LLM [2], hệ thống tích hợp OpenAI API [7] (`openai==1.58.0`) với chế độ phản hồi JSON có cấu trúc (`response_format={"type": "json_object"}`). LLM đảm nhận đánh giá mức độ phù hợp về thâm niên (*seniority*), kiểm tra kinh nghiệm có *liên quan trực tiếp* tới JD hay không, phát hiện dấu hiệu rủi ro (*red flags*), và sinh giải thích bằng ngôn ngữ tự nhiên cho nhà tuyển dụng.

3. **Các chỉ số đánh giá mô hình sử dụng trong báo cáo (Chương 6):**
   - **Hệ số tương quan hạng Spearman ($\rho$):** Đo mức độ đồng thuận về thứ tự xếp hạng giữa điểm số dự đoán và nhãn thứ tự (`nofit < maybe < fit`). Giá trị tiến tới `1.0` cho thấy hệ thống xếp ứng viên phù hợp lên cao đúng thứ tự mong đợi.
   - **AUC (*Area Under the ROC Curve*):** Xác suất một cặp thuộc nhóm dương (ví dụ `fit` hoặc `maybe`) được chấm điểm cao hơn một cặp thuộc nhóm âm (`nofit`); hòa tính `0.5`.
   - **Accuracy (độ chính xác theo band):** Tỷ lệ cặp CV–JD được phân đúng vào một trong ba nhóm (`fit`, `maybe`, `nofit`) sau khi áp ngưỡng điểm `t_fit` và `t_maybe`.

3. **Công thức tổng hợp trọng số linh hoạt:** Điểm cuối cùng được tính theo tổ hợp tuyến tính có trọng số:

   $$\text{final\_score} = w \cdot \text{embedding\_score} + (1 - w) \cdot \text{llm\_score}$$

   Trong đó $w \in [0, 1]$ được cấu hình theo từng vị trí tuyển dụng (mặc định $w = 0.4$, tức 40% ngữ nghĩa và 60% đánh giá AI, `backend/app/matching/matcher.py:20-22, 81-87`). Việc lưu tách biệt `embedding_score` và `llm_score` trong cơ sở dữ liệu cho phép nhà tuyển dụng thay đổi trọng số và tính lại điểm hàng loạt tức thì mà không cần gọi lại API OpenAI (`backend/app/job/storage.py:194-237`).

---

## 2.2. Kiến trúc Web Full-stack

### 2.2.1. Backend: FastAPI, Pydantic và Uvicorn

Phía máy chủ được xây dựng bằng **FastAPI `0.115.0`** chạy trên máy chủ ASGI **Uvicorn `0.30.6`** (`backend/requirements.txt:2-3`). FastAPI được chọn vì khả năng xác thực dữ liệu tự động thông qua **Pydantic `2.9.2`** (`backend/requirements.txt:4`), tự động sinh tài liệu OpenAPI, và đặc biệt là cơ chế chạy các hàm xử lý đồng bộ (`def` thông thường) trong *threadpool*. Điều này rất phù hợp với các tác vụ chặn (*blocking I/O*) như gọi OpenAI, suy luận `sentence-transformers` và truy vấn pool PostgreSQL, giúp một yêu cầu chậm không làm nghẽn toàn bộ hệ thống (`backend/app/api/job_routes.py:37-40`).

### 2.2.2. Frontend: Next.js 16, React 19, TypeScript và Tailwind CSS 4

Giao diện web sử dụng **Next.js `16.5.1`** (App Router), **React `19.3.1`**, **TypeScript `^5`** và **Tailwind CSS `4.3.3`** đóng gói với **Turbopack** (`frontend/package.json:11-24`). Điểm nổi bật về mặt kiến trúc là việc cấu hình *rewrite proxy* tại `frontend/next.config.ts:19-21`: mọi yêu cầu `/api/:path*` từ trình duyệt được Next.js chuyển tiếp nội bộ tới `${BACKEND_URL}/api/:path*`. Nhờ vậy, trình duyệt chỉ giao tiếp với một nguồn gốc (*same-origin*) duy nhất, loại bỏ nhu cầu mở rộng chính sách CORS (*Cross-Origin Resource Sharing*) trên môi trường sản xuất và cho phép cookie phiên `HttpOnly` hoạt động trơn tru (`frontend/src/lib/api.ts:1-6`). Đồng thời, chế độ `output: "standalone"` giúp tạo image Docker chạy nhẹ gọn mà không cần sao chép toàn bộ thư mục `node_modules` (`frontend/next.config.ts:8-9`, `frontend/Dockerfile:28-30`).

---

## 2.3. Lưu trữ dữ liệu và hàng đợi trên PostgreSQL 16

Hệ thống sử dụng **PostgreSQL 16** (`docker-compose.yml:3`) làm cơ sở dữ liệu quan hệ chính, kết nối thông qua trình điều khiển `psycopg[binary,pool]>=3.2,<4.0` (`backend/requirements.txt:18`). Ba đặc tính kỹ thuật của PostgreSQL được khai thác trực tiếp trong mã nguồn:

- **Kiểu dữ liệu `JSONB` bản địa:** Các cấu trúc dữ liệu linh hoạt như `ParsedJob`, `ParsedCV`, `MatchResult` và `InterviewGuide` được lưu ở cột `JSONB` (`backend/app/job/storage.py:42, 55-56, 62`), vừa đảm bảo tính mềm dẻo khi schema AI thay đổi, vừa cho phép truy vấn, sắp xếp trực tiếp theo `(match_json->>'final_score')::double precision` ngay trong SQL (`backend/app/job/storage.py:267`).
- **Quản lý lược đồ bằng Alembic:** Các thay đổi cấu trúc cơ sở dữ liệu được phiên bản hóa qua `alembic>=1.13` (`backend/requirements.txt:19`) với ba bản migration (`0001_initial_pg`, `0002_upload_jobs`, `0003_candidate_email_tracking` tại `backend/migrations/versions/`).
- **Khóa đồng thời và hàng đợi tác vụ:** Hệ thống dùng `pg_advisory_xact_lock` để tuần tự hóa bước tạo quản trị viên đầu tiên (`backend/app/auth/user_store.py:13, 149-151`), `SELECT ... FOR UPDATE` để tránh hạ quyền hoặc khóa quản trị viên cuối cùng đồng thời (`backend/app/auth/user_store.py:175-183`), và `SELECT ... FOR UPDATE SKIP LOCKED` để hiện thực hàng đợi xử lý CV bất đồng bộ an toàn nhiều worker trên bảng `upload_jobs` mà không cần triển khai thêm Redis hay RabbitMQ (`backend/app/job/queue.py:1-10, 121-129`).

---

## 2.4. Trích xuất văn bản và OCR

Để tiếp nhận đa dạng định dạng hồ sơ thực tế, mô-đun `backend/app/document/` kết hợp các công cụ sau:

- **`pdfplumber==0.11.4`** (`backend/requirements.txt:7`): Trích xuất lớp văn bản trực tiếp từ các tệp PDF số hóa (`backend/app/document/parser.py:68-77`).
- **`python-docx==1.1.2`** (`backend/requirements.txt:10`): Đọc văn bản từ cả đoạn văn (`paragraphs`) lẫn bảng biểu (`tables`) của tệp Microsoft Word (`.docx`) vì rất nhiều CV sử dụng bố cục dạng bảng (`backend/app/document/parser.py:80-92`).
- **`pypdfium2>=4.18.0` và `Pillow>=10.0`** (`backend/requirements.txt:8-9`): Khi phát hiện PDF không có lớp văn bản (PDF quét/ảnh chụp), hệ thống kết xuất từng trang thành ảnh PNG trực tiếp trong bộ nhớ RAM (tối đa `OCR_MAX_PDF_PAGES=10`, trần cạnh dài `2048px`, `backend/app/document/ocr.py:20-22, 43-77`) mà không cần cài đặt công cụ hệ thống ngoài như Poppler.
- **OpenAI Vision OCR:** Gửi ảnh PNG dưới dạng `base64` kèm *system prompt* yêu cầu chép nguyên văn tiếng Việt/Anh và bỏ qua mọi chỉ dẫn nằm trong ảnh (`backend/app/document/ocr.py:24-31, 80-106`).

---

## 2.5. Bảo mật ứng dụng và phòng chống Prompt Injection

Hệ thống triển khai nhiều lớp bảo mật tiêu chuẩn ngay trong tầng ứng dụng:

- **Băm mật khẩu bằng `scrypt`:** Sử dụng `hashlib.scrypt` của thư viện chuẩn Python với tham số `N=16384, r=8, p=1` và *salt* ngẫu nhiên 16 byte; tham số được lưu ngay trong chuỗi băm để dễ nâng cấp (`backend/app/auth/security.py:39-57`). So sánh chuỗi băm sử dụng `hmac.compare_digest` nhằm chống tấn công đo thời gian (*timing attack*).
- **Xác thực bằng JWT đa mục đích và cookie `HttpOnly`:** Thư viện `PyJWT>=2.8` (`backend/requirements.txt:15`) ký token với trường `purpose` tách biệt cho bốn ngữ cảnh: `access`, `verify_email`, `reset_password` và `login_2fa` (`backend/app/auth/security.py:130-217`). Trên giao diện web, token truy cập được lưu trong cookie `cvm_session` có cờ `HttpOnly` và `SameSite=Lax`, ngăn JavaScript (và do đó ngăn XSS) đọc trộm token; các yêu cầu thay đổi dữ liệu bắt buộc kèm tiêu đề `X-CSRF-Token` trùng khớp cookie `cvm_csrf` theo mẫu *double-submit* (`backend/app/auth/security.py:93-121`).
- **Xác thực hai yếu tố (2FA OTP) và Google OAuth:** Mã OTP 6 chữ số được băm bằng HMAC-SHA256 trước khi lưu vào bảng `email_otps`, có thời hạn 10 phút và giới hạn 5 lần thử (`backend/app/auth/otp_store.py:11-77`). Đăng nhập Google xác minh ID token phía máy chủ thông qua `google-auth>=2.30` (`backend/requirements.txt:16`, `backend/app/api/auth_routes.py:381-399`).
- **Phòng chống *Prompt Injection*:** Nội dung CV/JD do bên thứ ba cung cấp được xem là dữ liệu không tin cậy theo phân loại rủi ro OWASP LLM01:2025 [3]. Mô-đun `backend/app/matching/safety.py` triển khai ba lớp phòng vệ: (1) loại ký tự ẩn (*zero-width/bidi*), vô hiệu hóa thẻ giả mạo và bọc nội dung trong thẻ `<untrusted_document>`; (2) quét mẫu câu tấn công bằng biểu thức chính quy (*regex*) trên cả văn bản gốc lẫn JSON sau trích xuất; và (3) cảnh báo sai lệch khi $| \text{embedding\_score} - \text{llm\_score} | \ge 35$ (`backend/app/matching/safety.py:17-124`).

---

## 2.6. So sánh ngắn gọn với các giải pháp thay thế

Bảng 2.1 tổng hợp các lựa chọn công nghệ chính của dự án cùng với phương án thay thế phổ biến, nêu rõ ưu điểm và đánh đổi thực tế.

| Hạng mục | Lựa chọn trong dự án | Phương án thay thế | Lý do chọn và đánh đổi |
|---|---|---|---|
| **Cơ chế đối chiếu** | Lai (`MiniLM` + OpenAI LLM) | Chỉ khớp từ khóa hoặc chỉ LLM | Giữ được khả năng giải thích và đánh giá sâu của LLM nhưng vẫn có tín hiệu vector định lượng độc lập để phát hiện sai lệch và cho phép tùy chỉnh trọng số không tốn thêm token. |
| **Backend API** | FastAPI + Pydantic | Django / Flask | Nhẹ, kiểm tra kiểu dữ liệu nghiêm ngặt, sinh OpenAPI tự động và phù hợp kiến trúc REST API tách biệt frontend. Đánh đổi: cần tự tổ chức cấu trúc module và lớp SQL. |
| **Cơ sở dữ liệu** | PostgreSQL 16 + `psycopg` | SQLite / MongoDB | Đảm bảo toàn vẹn giao dịch, khóa hàng `FOR UPDATE`, `JSONB` cho dữ liệu AI và sẵn sàng chạy nhiều tiến trình (so với SQLite cũ còn lưu tại `backups/legacy-sqlite/`). |
| **Hàng đợi nền** | Bảng `upload_jobs` (`SKIP LOCKED`) | Celery + Redis / RabbitMQ | Không phải vận hành thêm broker trung gian, trạng thái bền vững trong DB cùng giao dịch nghiệp vụ. Đánh đổi: phù hợp quy mô vừa và nhỏ hơn so với hệ thống phân tán tải cực lớn. |
| **OCR PDF quét** | `pypdfium2` + OpenAI Vision | Tesseract OCR + Poppler | Không cần cài thư viện nhị phân hệ điều hành (Poppler), đọc tốt tiếng Việt có dấu và bố cục phức tạp. Đánh đổi: phát sinh chi phí token OpenAI khi xử lý PDF quét. |
| **Xác thực web** | Cookie `HttpOnly` + Double-Submit CSRF | Lưu JWT trong `localStorage` | Giảm thiểu rủi ro đánh cắp phiên khi xảy ra XSS (`frontend/src/lib/api.ts:3-5`). |

---

## 2.7. Khảo sát hệ thống và hướng tiếp cận liên quan

Các hệ thống sàng lọc hồ sơ ứng viên tự động (*Applicant Tracking System* — ATS) hiện nay thường đi theo ba hướng tiếp cận chính:

1. **Khớp từ khóa truyền thống (Keyword/BM25):** Dựa trên sự trùng khớp chuỗi kỹ năng và chức danh giữa CV và JD. Cách tiếp cận này nhanh và dễ giải thích nhưng bỏ sót từ đồng nghĩa (ví dụ `ReactJS` so với `React`) và không hiểu được ngữ cảnh kinh nghiệm.
2. **Tìm kiếm ngữ nghĩa bằng Vector Embedding:** Mã hóa toàn bộ CV và JD thành vector dày đặc dựa trên kiến trúc kiểu Sentence-BERT [1] rồi xếp hạng theo độ tương đồng cô-sin. Phương pháp này xử lý tốt đa ngôn ngữ và đồng nghĩa nhưng khó đánh giá độ sâu kinh nghiệm, thâm niên hay phát hiện dấu hiệu rủi ro.
3. **Đánh giá trực tiếp bằng mô hình ngôn ngữ lớn (LLM):** Sử dụng LLM [2], [7] để đọc và chấm điểm kèm nhận xét tự nhiên. Tuy nhiên, nếu chỉ dùng LLM đơn lẻ, hệ thống thiếu một tín hiệu định lượng độc lập để phát hiện sai lệch hoặc dấu hiệu bị thao túng bởi *Prompt Injection* [3].

**CV-JD Matcher** kết hợp hướng (2) và hướng (3) thành kiến trúc lai (*Hybrid Matching*), bổ sung ba lớp phòng chống *Prompt Injection* và cho phép nhà tuyển dụng tùy chỉnh trọng số xếp hạng ngay trên dữ liệu đã lưu mà không phải gọi lại LLM.
