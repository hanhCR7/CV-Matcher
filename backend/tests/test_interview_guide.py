"""Kiểm thử tính năng AI sinh bộ câu hỏi phỏng vấn riêng cho từng ứng viên & bảo mật quyền riêng tư."""
from __future__ import annotations

from dataclasses import replace

import pytest

from app.candidate import interview
from app.core.models import ParsedCV
from app.core.permissions import get_current_user
from app.document import extractor
from app.main import app
from app.matching import matcher

from .conftest import TEST_ADMIN, make_match

CV_FILES = [("files", ("cv.txt", b"resume", "text/plain"))]


def _as(user):
    app.dependency_overrides[get_current_user] = lambda: user


def test_generate_interview_guide_filters_invalid_items_and_passes_context(sample_cv, sample_job, monkeypatch):
    captured = {}

    def fake_call_json(sys_prompt, user_payload, max_completion_tokens=2000):
        captured["payload"] = user_payload
        return {
            "focus_summary": "Đào sâu kinh nghiệm Python thực tế và khả năng tiếp cận Docker.",
            "questions": [
                {
                    "category": "Kỹ năng còn thiếu",
                    "question": "Bạn đã từng đóng gói ứng dụng Python lên môi trường production theo cách nào?",
                    "why_ask": "CV chưa nêu kinh nghiệm Docker là kỹ năng bắt buộc của JD.",
                    "expected_signals": "Hiểu quy trình triển khai, môi trường cô lập và sẵn sàng học container nhanh.",
                },
                {"category": "Rỗng", "question": "   "},
                "invalid-item",
            ],
        }

    monkeypatch.setattr(interview, "_call_json", fake_call_json)
    match = make_match(76.0, matched_skills=["Python"], missing_required_skills=["Docker"])
    guide = interview.generate_interview_guide(sample_cv, sample_job, match)

    assert "Nguyen Van A" in captured["payload"]
    assert "Backend Developer" in captured["payload"]
    assert "Docker" in captured["payload"]
    assert "KHÔNG nhắc tới 'bản đối chiếu/đối sánh'" in captured["payload"]
    assert 'gọi ứng viên thống nhất là "bạn"' in interview.INTERVIEW_SYSTEM_PROMPT
    assert "phần đối sánh" in interview.INTERVIEW_SYSTEM_PROMPT
    assert len(guide.questions) == 1
    assert guide.questions[0].category == "Kỹ năng còn thiếu"
    assert guide.generated_at is not None


def test_generate_interview_guide_raises_when_no_valid_questions(sample_cv, sample_job, monkeypatch):
    monkeypatch.setattr(interview, "_call_json", lambda *a, **kw: {"questions": []})
    with pytest.raises(ValueError, match="không trả về câu hỏi"):
        interview.generate_interview_guide(sample_cv, sample_job, make_match())


def test_interview_guide_endpoint_persistence_and_candidate_privacy(client, sample_job, monkeypatch):
    monkeypatch.setattr(extractor, "extract_job", lambda text: sample_job)
    monkeypatch.setattr(
        extractor,
        "extract_cv",
        lambda text: ParsedCV(full_name="Le Van C", email="c@test.com", skills=["Python"]),
    )
    monkeypatch.setattr(
        matcher,
        "match_cv_to_job",
        lambda cv, job: make_match(80.0, matched_skills=["Python"], missing_required_skills=["Docker"]),
    )

    llm_calls = {"count": 0}

    def fake_interview_llm(sys_prompt, user_payload, max_completion_tokens=2000):
        llm_calls["count"] += 1
        return {
            "focus_summary": "Kiểm tra kinh nghiệm API và khoảng trống Docker.",
            "questions": [
                {
                    "category": "Kiểm chứng dự án",
                    "question": "Hãy mô tả kiến trúc service Python lớn nhất bạn từng xây dựng?",
                    "why_ask": "Đối chiếu với yêu cầu thiết kế REST API của vị trí.",
                    "expected_signals": "Nêu rõ cách tổ chức module, xử lý lỗi và tối ưu truy vấn.",
                }
            ],
        }

    monkeypatch.setattr(interview, "_call_json", fake_interview_llm)

    recruiter = replace(TEST_ADMIN, id="rec-iv", email="hr@test.com", role="recruiter")
    other_hr = replace(TEST_ADMIN, id="rec-iv-2", email="hr2@test.com", role="recruiter")
    applicant = replace(TEST_ADMIN, id="app-iv", email="c@test.com", role="viewer")

    _as(recruiter)
    job = client.post("/api/jobs", json={"raw_text": "Backend JD"}).json()

    _as(applicant)
    cand = client.post(f"/api/jobs/{job['id']}/candidates", files=CV_FILES).json()["candidates"][0]
    cand_id = cand["id"]
    assert cand["interview_guide"] is None

    # Ứng viên và HR không phải chủ job KHÔNG được sinh bộ câu hỏi phỏng vấn
    assert client.post(f"/api/candidates/{cand_id}/interview-guide").status_code == 403
    _as(other_hr)
    assert client.post(f"/api/candidates/{cand_id}/interview-guide").status_code == 403

    # Chủ job sinh bộ câu hỏi thành công và lưu bền vững vào SQLite
    _as(recruiter)
    res = client.post(f"/api/candidates/{cand_id}/interview-guide")
    assert res.status_code == 200, res.text
    guide = res.json()["interview_guide"]
    assert guide is not None
    assert guide["focus_summary"] == "Kiểm tra kinh nghiệm API và khoảng trống Docker."
    assert len(guide["questions"]) == 1
    assert llm_calls["count"] == 1

    # Chủ job tải lại danh sách ứng viên thấy sẵn bộ câu hỏi đã lưu (không tốn thêm lượt gọi LLM)
    hr_list = client.get(f"/api/jobs/{job['id']}/candidates").json()
    assert hr_list[0]["interview_guide"]["questions"][0]["category"] == "Kiểm chứng dự án"
    assert llm_calls["count"] == 1

    # Ứng viên xem lại hồ sơ của mình: TUYỆT ĐỐI KHÔNG thấy bộ câu hỏi phỏng vấn nội bộ của HR
    _as(applicant)
    cand_list = client.get(f"/api/jobs/{job['id']}/candidates").json()
    assert cand_list[0]["interview_guide"] is None


def test_generate_interview_guide_caps_at_8_and_defaults_category(sample_cv, sample_job, monkeypatch):
    def fake_call_json(sys_prompt, user_payload, max_completion_tokens=2000):
        return {
            "focus_summary": "  Kiểm tra diện rộng.  ",
            "questions": [
                {"category": "" if i == 0 else f"Nhóm {i}", "question": f"Câu hỏi số {i + 1}?"}
                for i in range(11)
            ],
        }

    monkeypatch.setattr(interview, "_call_json", fake_call_json)
    guide = interview.generate_interview_guide(sample_cv, sample_job, make_match())
    assert guide.focus_summary == "Kiểm tra diện rộng."
    assert len(guide.questions) == 8
    assert guide.questions[0].category == "Chuyên môn"
    assert guide.questions[7].question == "Câu hỏi số 8?"


def test_interview_guide_404_audit_log_regeneration_and_502_preservation(client, sample_job, monkeypatch):
    from app.core import audit

    monkeypatch.setattr(extractor, "extract_job", lambda text: sample_job)
    monkeypatch.setattr(
        extractor,
        "extract_cv",
        lambda text: ParsedCV(full_name="Tran Thi B", email="b@test.com", skills=["Python"]),
    )
    monkeypatch.setattr(matcher, "match_cv_to_job", lambda cv, job: make_match(72.0))

    recruiter = replace(TEST_ADMIN, id="rec-iv-audit", email="hr-audit@test.com", role="recruiter")
    _as(recruiter)
    assert client.post("/api/candidates/missing-cand-id/interview-guide").status_code == 404

    job = client.post("/api/jobs", json={"raw_text": "Backend JD"}).json()
    cand_id = client.post(f"/api/jobs/{job['id']}/candidates", files=CV_FILES).json()["candidates"][0]["id"]

    # Lần 1: Chủ job tạo mới -> ghi Audit Log "Tạo mới"
    monkeypatch.setattr(
        interview,
        "_call_json",
        lambda *a, **kw: {
            "focus_summary": "Bản lần 1",
            "questions": [{"category": "Dự án", "question": "Câu hỏi lần 1?"}],
        },
    )
    r1 = client.post(f"/api/candidates/{cand_id}/interview-guide")
    assert r1.status_code == 200
    assert r1.json()["interview_guide"]["focus_summary"] == "Bản lần 1"

    logs = audit.list_logs(action="candidate.interview_guide")
    assert len(logs) == 1
    assert "Tạo mới 1 câu hỏi" in logs[0].detail
    assert logs[0].target_label == "Tran Thi B"

    # Lần 2: Nếu LLM gặp sự cố giữa chừng -> trả 502 và GIỮ NGUYÊN bản lần 1 trong DB
    def broken_llm(*a, **kw):
        raise RuntimeError("OpenAI timeout")

    monkeypatch.setattr(interview, "_call_json", broken_llm)
    r_err = client.post(f"/api/candidates/{cand_id}/interview-guide")
    assert r_err.status_code == 502
    cached = client.get(f"/api/jobs/{job['id']}/candidates").json()[0]
    assert cached["interview_guide"]["focus_summary"] == "Bản lần 1"

    # Lần 3: Admin tạo lại thành công -> cập nhật bản lần 2 & ghi Audit Log "Tạo lại"
    _as(TEST_ADMIN)
    monkeypatch.setattr(
        interview,
        "_call_json",
        lambda *a, **kw: {
            "focus_summary": "Bản lần 2 do Admin tạo lại",
            "questions": [
                {"category": "Kiến trúc", "question": "Câu hỏi 2.1?"},
                {"category": "Tình huống", "question": "Câu hỏi 2.2?"},
            ],
        },
    )
    r2 = client.post(f"/api/candidates/{cand_id}/interview-guide")
    assert r2.status_code == 200
    assert r2.json()["interview_guide"]["focus_summary"] == "Bản lần 2 do Admin tạo lại"
    assert len(r2.json()["interview_guide"]["questions"]) == 2

    logs_after = audit.list_logs(action="candidate.interview_guide")
    assert len(logs_after) == 2
    assert any("Tạo lại 2 câu hỏi" in item.detail for item in logs_after)


def test_legacy_sqlite_table_migrates_cleanly_without_interview_guide_column(tmp_path, tmp_db):
    import sqlite3
    from app.job import storage
    from scripts.migrate_sqlite_to_postgres import migrate_sqlite_to_postgres

    legacy_db = tmp_path / "legacy.db"
    conn = sqlite3.connect(str(legacy_db))
    conn.executescript(
        """
        CREATE TABLE jobs (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            raw_text TEXT NOT NULL,
            parsed_json TEXT NOT NULL,
            created_at TEXT NOT NULL,
            owner_id TEXT
        );
        CREATE TABLE candidates (
            id TEXT PRIMARY KEY,
            job_id TEXT NOT NULL REFERENCES jobs(id),
            filename TEXT NOT NULL,
            parsed_json TEXT NOT NULL,
            match_json TEXT NOT NULL,
            created_at TEXT NOT NULL,
            owner_id TEXT,
            status TEXT NOT NULL DEFAULT 'new',
            recruiter_note TEXT NOT NULL DEFAULT ''
        );
        """
    )
    conn.execute(
        "INSERT INTO jobs (id, title, raw_text, parsed_json, created_at, owner_id) VALUES (?, ?, ?, ?, ?, ?)",
        ("j-legacy", "Legacy Job", "JD", "{}", "2026-01-01T00:00:00+00:00", None),
    )
    conn.execute(
        "INSERT INTO candidates (id, job_id, filename, parsed_json, match_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        (
            "c-legacy",
            "j-legacy",
            "cv.pdf",
            "{}",
            '{"embedding_score": 70, "llm_score": 80, "final_score": 76}',
            "2026-01-01T00:00:00+00:00",
        ),
    )
    conn.commit()
    conn.close()

    stats = migrate_sqlite_to_postgres(legacy_db, tmp_db)
    assert stats["candidates"]["migrated"] == 1

    cand = storage.get_candidate("c-legacy")
    assert cand is not None
    assert cand.interview_guide is None
