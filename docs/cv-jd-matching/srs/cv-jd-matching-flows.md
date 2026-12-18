---
feature: cv-jd-matching
doc_type: flows
status: draft
updated: 2026-12-16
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
