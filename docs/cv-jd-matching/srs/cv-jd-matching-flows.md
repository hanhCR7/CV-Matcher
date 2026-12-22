---
feature: cv-jd-matching
doc_type: flows
status: draft
updated: 2026-12-21
---

# Luồng Nghiệp Vụ — Đối Chiếu & Sàng Lọc Hồ Sơ CV-JD

## Flow: Quy trình tuyển dụng và sàng lọc hồ sơ CV-JD (Swimlane)
**Trigger**: Nhà tuyển dụng tạo mới một vị trí tuyển dụng bằng cách nhập mô tả công việc hoặc tải tệp JD lên hệ thống.
**Related UC**: TBD
**Related FR**: TBD

![Quy trình tuyển dụng và sàng lọc hồ sơ CV-JD — swimlane](./cv-jd-matching-end-to-end-screening-swimlane.svg)

**Tóm tắt phạm vi nghiệp vụ:**
- **4 vai trò tham gia:** Nhà tuyển dụng, Hệ thống CV-JD Matcher, Dịch vụ AI và Email, Ứng viên.
- **Các chặng chính:** Khởi tạo và bóc tách tiêu chí JD → Nộp hồ sơ CV (cá nhân hoặc hàng loạt) → Trích xuất thông tin & chấm điểm đối chiếu kết hợp ngữ nghĩa (40%) và đánh giá chuyên sâu AI (60%) → Sàng lọc nhanh theo ngưỡng điểm hoặc xét duyệt thủ công → Phỏng vấn & chốt trạng thái tuyển dụng → Thông báo kết quả cho ứng viên.

## Flow: Quy trình sàng lọc hồ sơ và gửi email thông báo bán tự động cho ứng viên (Swimlane)
**Trigger**: Nhà tuyển dụng mở bảng Sàng lọc nhanh theo ngưỡng điểm hoặc bấm chuyển trạng thái trên thẻ hồ sơ ứng viên.
**Related UC**: TBD
**Related FR**: TBD

![Quy trình sàng lọc hồ sơ và gửi email thông báo bán tự động cho ứng viên — swimlane](./cv-jd-matching-semi-auto-candidate-email-swimlane.svg)

**Tóm tắt quy tắc nghiệp vụ:**
- **4 vai trò tham gia:** Nhà tuyển dụng, Hệ thống CV-JD Matcher, Dịch vụ Email, Ứng viên.
- **Tùy chọn gửi thư hàng loạt theo ngưỡng:** Trong bảng Sàng lọc nhanh, Nhà tuyển dụng có thể bật gửi email thông báo cho nhóm đạt ngưỡng `Shortlist` và bật riêng ô tích gửi thư cảm ơn/từ chối cho nhóm dưới ngưỡng `Từ chối` (ô tích nhóm `Từ chối` mặc định tắt để tránh gửi nhầm hàng loạt), kèm lời nhắn chung.
- **Phân 3 nhóm kiểm duyệt an toàn trước khi gửi:** Hệ thống chỉ xét các hồ sơ `Mới nộp` thuộc ngưỡng và tự động chia danh sách xem trước thành: (1) *Đủ điều kiện* — có email hợp lệ, chưa gửi thông báo ở trạng thái này và không có cảnh báo bất thường (mặc định tích chọn); (2) *Cần xem tay* — có cờ cảnh báo nghi vấn nội dung ẩn hoặc chênh lệch điểm lớn (mặc định bỏ tích để Nhà tuyển dụng tự kiểm tra); (3) *Không gửi email* — thiếu email hợp lệ hoặc đã gửi thông báo trạng thái này trước đó (khóa ô tích, nhắc liên hệ qua số điện thoại nếu thiếu email).
- **Đồng nhất thao tác duyệt lẻ trên thẻ ứng viên:** Khi Nhà tuyển dụng bấm chuyển trạng thái lẻ sang `Shortlist` (cùng với `Mời phỏng vấn`, `Trúng tuyển`, `Từ chối`), hệ thống đều mở khung xác nhận trạng thái, ghi chú nội bộ và tùy chọn gửi email thông báo riêng.
- **Xử lý lỗi độc lập và chống gửi trùng:** Trạng thái hồ sơ được lưu trước khi gửi thư; mỗi hộp thư được gửi độc lập để một địa chỉ lỗi không làm gián đoạn cả lô. Hồ sơ gửi thành công được gắn dấu thời điểm gửi để chống gửi lặp ở các đợt sàng lọc tiếp theo; hồ sơ gửi lỗi được giữ nguyên trạng thái mới và báo lại danh sách để Nhà tuyển dụng gửi lại sau.
