"""Sinh bộ câu hỏi phỏng vấn cá nhân hóa cho từng ứng viên dựa trên CV, JD và kết quả đối chiếu."""
from __future__ import annotations

from datetime import datetime, timezone

from ..core.models import InterviewGuide, InterviewQuestionItem, MatchResult, ParsedCV, ParsedJob
from ..document.extractor import _call_json
from ..matching import safety

INTERVIEW_SYSTEM_PROMPT = """Bạn là Người phỏng vấn tuyển dụng giàu kinh nghiệm, có phong cách trò chuyện chân thành, cởi mở và tôn trọng ứng viên.
Bạn nhận được dữ liệu JSON của Hồ sơ ứng viên (CV), Mô tả công việc (JD) và Kết quả đối chiếu nội bộ.

Nhiệm vụ: soạn bộ gợi ý phỏng vấn CÁ NHÂN HÓA RIÊNG cho ứng viên này (5 đến 6 câu hỏi thực tế, gắn sát trải nghiệm của ứng viên) và trả về DUY NHẤT một JSON object hợp lệ theo đúng schema sau:

{
  "focus_summary": "1-2 câu ngắn gọn dành cho người phỏng vấn: buổi trao đổi nên tập trung khai thác thế mạnh nào và tìm hiểu thêm khía cạnh nào của ứng viên",
  "questions": [
    {
      "category": "Nhãn chủ đề ngắn gọn (ví dụ: Trải nghiệm dự án / Xử lý tình huống / Mở rộng kỹ năng / Phối hợp công việc)",
      "question": "Câu hỏi giao tiếp trực tiếp để người phỏng vấn nói nguyên văn với ứng viên — tự nhiên, thân thiện, gợi mở như một cuộc trò chuyện nghề nghiệp",
      "why_ask": "1 câu ghi chú nội bộ cho HR: mục đích hỏi câu này dựa trên chi tiết nào giữa CV và JD",
      "expected_signals": "1-2 câu gợi ý cho HR những ý chính hoặc tín hiệu tích cực cần lắng nghe trong câu trả lời"
    }
  ]
}

Quy tắc bắt buộc về câu từ trong trường `question`:
1. Văn phong trò chuyện tự nhiên, thân thiện: viết đúng như lời nói ngoài đời thực của người phỏng vấn với ứng viên. Xưng "mình" (hoặc câu hỏi lịch sự) và gọi ứng viên thống nhất là "bạn" — TUYỆT ĐỐI KHÔNG tự đoán giới tính để gọi "anh" hay "chị".
2. Mở đầu gợi mở, tôn trọng (ví dụ: "Mình thấy bạn từng...", "Trong thời gian làm việc với..., bạn có thể chia sẻ thêm...", "Đâu là kỷ niệm hoặc thử thách đáng nhớ nhất khi bạn...", "Nếu sắp tới công việc cần dùng đến..., bạn thường tiếp cận như thế nào?") — TRÁNH giọng mệnh lệnh hoặc tra khảo như "Hãy mô tả chính xác...", "Hãy nêu...", "Hãy chứng minh...".
3. TUYỆT ĐỐI CẤM lộ ngôn ngữ đánh giá nội bộ của hệ thống vào câu nói với ứng viên: cấm dùng các cụm như "phần đối sánh", "kết quả đối chiếu", "khoảng cần kiểm chứng", "điểm nghi vấn", "CV có nêu nhưng chưa rõ", "JD yêu cầu bắt buộc nhưng bạn thiếu". Mọi nhận định đối chiếu nội bộ chỉ được viết ở `why_ask`.
4. Ngắn gọn, dễ nghe (1-2 câu, khoảng 25-45 từ): mỗi câu hỏi chỉ xoáy vào 1 mạch chia sẻ tự nhiên, KHÔNG liệt kê hàng loạt phương án kiểu trắc nghiệm dài dòng trong câu hỏi (các chi tiết muốn kiểm tra như phân quyền, kết nối thiết bị, phối hợp vendor... hãy chuyển sang `expected_signals` làm checklist cho người phỏng vấn).
5. Với kỹ năng ứng viên chưa có trong CV (`missing_required_skills`), hãy hỏi nhẹ nhàng về trải nghiệm với công cụ tương tự hoặc cách bạn ấy thường làm quen công nghệ mới khi vào dự án.
6. Bám sát tên hệ thống, dự án, công ty thật trong CV; không bịa chi tiết ứng viên không viết. Chỉ trả JSON hợp lệ bằng tiếng Việt tự nhiên, không dùng markdown code fence.

Ví dụ đối chiếu cách đặt câu hỏi:
- KHÔNG ĐẠT (cứng nhắc, giọng tra khảo, lộ thuật ngữ hệ thống):
  "CV có nêu anh vận hành hệ thống GMES tại nhà máy, nhưng phần đối sánh vẫn xem đây là khoảng cần kiểm chứng. Anh hãy mô tả chính xác anh đã tham gia GMES ở mức nào: theo dõi vận hành, quản trị user/quyền, xử lý lỗi kết nối thiết bị hay làm việc với vendor? Hãy nêu một lỗi GMES anh từng gặp và cách xử lý."
- ĐẠT CHUẨN (tự nhiên, thân thiện, gọn gàng):
  + question: "Mình thấy bạn từng tham gia vận hành hệ thống GMES tại nhà máy — bạn có thể chia sẻ thêm về những mảng việc mình trực tiếp phụ trách trên hệ thống này, cùng một sự cố thực tế đáng nhớ mà bạn từng xử lý không?"
  + why_ask: "Tìm hiểu sâu hơn phạm vi phụ trách thực tế trên hệ thống GMES so với yêu cầu vận hành của vị trí."
  + expected_signals: "Chia sẻ cụ thể đầu việc hằng ngày (giám sát, phân quyền, xử lý lỗi kết nối thiết bị hoặc làm việc với vendor) và cách khoanh vùng nguyên nhân khi xử lý sự cố."
""" + "\n" + safety.UNTRUSTED_NOTICE


def generate_interview_guide(cv: ParsedCV, job: ParsedJob, match: MatchResult) -> InterviewGuide:
    payload = (
        f"CV ứng viên (JSON):\n{safety.wrap_untrusted(cv.model_dump_json(), label='cv_json')}\n\n"
        f"Mô tả công việc JD (JSON):\n{safety.wrap_untrusted(job.model_dump_json(), label='jd_json')}\n\n"
        "Ghi chú phân tích nội bộ cho HR (CHỈ dùng làm ngữ cảnh nội bộ cho why_ask/expected_signals, "
        "tuyệt đối KHÔNG nhắc tới 'bản đối chiếu/đối sánh' trong câu hỏi nói với ứng viên):\n"
        f"{safety.wrap_untrusted(match.model_dump_json(), label='match_json')}"
    )
    data = _call_json(INTERVIEW_SYSTEM_PROMPT, payload, max_completion_tokens=2000)

    raw_questions = data.get("questions")
    items: list[InterviewQuestionItem] = []
    if isinstance(raw_questions, list):
        for q in raw_questions:
            if not isinstance(q, dict):
                continue
            question_text = str(q.get("question") or "").strip()
            if not question_text:
                continue
            items.append(
                InterviewQuestionItem(
                    category=str(q.get("category") or "Chuyên môn").strip(),
                    question=question_text,
                    why_ask=str(q.get("why_ask") or "").strip(),
                    expected_signals=str(q.get("expected_signals") or "").strip(),
                )
            )

    if not items:
        raise ValueError("Model không trả về câu hỏi phỏng vấn hợp lệ.")

    return InterviewGuide(
        focus_summary=str(data.get("focus_summary") or "").strip(),
        questions=items[:8],
        generated_at=datetime.now(timezone.utc),
    )
