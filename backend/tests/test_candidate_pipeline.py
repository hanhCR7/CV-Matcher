"""Kiểm thử quy trình Shortlist: trạng thái hồ sơ, bảo mật ghi chú nội bộ HR và gửi email mời phỏng vấn."""
from __future__ import annotations

from dataclasses import replace

from app.core import mailer
from app.core.models import ParsedCV
from app.core.permissions import get_current_user
from app.document import extractor
from app.main import app
from app.matching import matcher

from .conftest import TEST_ADMIN, make_match

CV_FILES = [("files", ("cv.txt", b"resume", "text/plain"))]


def _as(user):
    app.dependency_overrides[get_current_user] = lambda: user


def test_pipeline_status_hr_note_privacy_and_email_notification(client, sample_job, monkeypatch):
    monkeypatch.setattr(extractor, "extract_job", lambda text: sample_job)
    monkeypatch.setattr(
        extractor,
        "extract_cv",
        lambda text: ParsedCV(full_name="Tran Thi B", email="candidate@test.com"),
    )
    monkeypatch.setattr(matcher, "match_cv_to_job", lambda cv, job: make_match(82.0))

    recruiter = replace(TEST_ADMIN, id="rec-1", email="hr@test.com", role="recruiter")
    applicant = replace(TEST_ADMIN, id="cand-1", email="cand_acc@test.com", role="viewer")

    # Nhà tuyển dụng tạo vị trí
    _as(recruiter)
    job = client.post("/api/jobs", json={"raw_text": "Backend JD"}).json()

    # Ứng viên nộp CV vào vị trí
    _as(applicant)
    uploaded = client.post(f"/api/jobs/{job['id']}/candidates", files=CV_FILES).json()["candidates"][0]
    cand_id = uploaded["id"]
    assert uploaded["status"] == "new"
    assert uploaded["recruiter_note"] == ""

    # Ứng viên KHÔNG được phép tự đổi trạng thái hồ sơ của mình
    assert client.patch(f"/api/candidates/{cand_id}", json={"status": "hired"}).status_code == 403

    # Nhà tuyển dụng khác (không phải chủ job) cũng không được sửa
    other_hr = replace(TEST_ADMIN, id="rec-2", email="hr2@test.com", role="recruiter")
    _as(other_hr)
    assert client.patch(f"/api/candidates/{cand_id}", json={"status": "shortlisted"}).status_code == 403

    # Chủ job đưa vào Shortlist + lưu ghi chú nội bộ
    _as(recruiter)
    assert client.patch(f"/api/candidates/{cand_id}", json={"status": "invalid_status"}).status_code == 400

    patched = client.patch(
        f"/api/candidates/{cand_id}",
        json={"status": "shortlisted", "recruiter_note": "CV rất tốt, cần hỏi sâu về Kubernetes"},
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["status"] == "shortlisted"
    assert patched.json()["recruiter_note"] == "CV rất tốt, cần hỏi sâu về Kubernetes"

    # Chủ job xem danh sách thấy đầy đủ ghi chú nội bộ
    hr_view = client.get(f"/api/jobs/{job['id']}/candidates").json()[0]
    assert hr_view["status"] == "shortlisted"
    assert hr_view["recruiter_note"] == "CV rất tốt, cần hỏi sâu về Kubernetes"

    # Ứng viên xem hồ sơ của mình: thấy trạng thái mới ("shortlisted") nhưng KHÔNG thấy ghi chú nội bộ HR
    _as(applicant)
    cand_view = client.get(f"/api/jobs/{job['id']}/candidates").json()[0]
    assert cand_view["status"] == "shortlisted"
    assert cand_view["recruiter_note"] == ""

    # Chủ job chuyển sang "interview" kèm gửi email mời phỏng vấn
    sent: list[tuple[str, str, str]] = []
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setattr(mailer, "send_email", lambda to, subj, body: sent.append((to, subj, body)))

    _as(recruiter)
    interview_res = client.patch(
        f"/api/candidates/{cand_id}",
        json={
            "status": "interview",
            "notify_email": True,
            "email_message": "Thời gian: 14h00 Thứ Năm qua Google Meet (link sẽ gửi trong lịch).",
        },
    )
    assert interview_res.status_code == 200, interview_res.text
    assert interview_res.json()["status"] == "interview"
    assert len(sent) == 1
    to_addr, subj, body = sent[0]
    assert to_addr == "candidate@test.com"
    assert "Thư mời phỏng vấn" in subj
    assert "14h00 Thứ Năm" in body

    # Kiểm tra audit log có ghi nhận sự kiện đổi trạng thái
    _as(TEST_ADMIN)
    logs = client.get("/api/audit-logs?action=candidate.status_change").json()
    assert len(logs) >= 2
    assert any("interview" in entry["detail"] for entry in logs)


def test_bulk_auto_triage_only_updates_new_candidates(client, sample_job, monkeypatch):
    monkeypatch.setattr(extractor, "extract_job", lambda text: sample_job)

    scores = [85.0, 62.0, 38.0, 30.0]
    idx = {"i": 0}

    def fake_extract_cv(text):
        n = idx["i"] + 1
        return ParsedCV(full_name=f"Cand {n}", email=f"c{n}@test.com")

    def fake_match(cv, job):
        s = scores[idx["i"]]
        idx["i"] += 1
        return make_match(s)

    monkeypatch.setattr(extractor, "extract_cv", fake_extract_cv)
    monkeypatch.setattr(matcher, "match_cv_to_job", fake_match)

    recruiter = replace(TEST_ADMIN, id="rec-triage", email="hr@test.com", role="recruiter")
    applicant = replace(TEST_ADMIN, id="app-triage", email="app@test.com", role="viewer")

    _as(recruiter)
    job = client.post("/api/jobs", json={"raw_text": "Backend JD"}).json()
    files = [("files", (f"c{i}.txt", b"cv", "text/plain")) for i in range(4)]
    uploaded = client.post(f"/api/jobs/{job['id']}/candidates", files=files).json()["candidates"]

    # Giả sử ứng viên 30 điểm đã được HR chủ động mời phỏng vấn từ trước -> auto-triage KHÔNG được phép ghi đè
    low_but_manual_id = [c for c in uploaded if c["match"]["final_score"] == 30.0][0]["id"]
    client.patch(f"/api/candidates/{low_but_manual_id}", json={"status": "interview"})

    # Ứng viên không có quyền chạy auto-triage
    _as(applicant)
    assert client.post(f"/api/jobs/{job['id']}/candidates/auto-triage", json={}).status_code == 403

    # Ngưỡng sai logic (reject_below > shortlist_from) -> 400
    _as(recruiter)
    assert (
        client.post(
            f"/api/jobs/{job['id']}/candidates/auto-triage",
            json={"shortlist_from": 50, "reject_below": 70},
        ).status_code
        == 400
    )

    # Thực hiện sàng lọc nhanh chuẩn (<50 Từ chối, >=75 Shortlist)
    res = client.post(
        f"/api/jobs/{job['id']}/candidates/auto-triage",
        json={"shortlist_from": 75, "reject_below": 50},
    )
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["shortlisted_count"] == 1  # ứng viên 85đ
    assert data["rejected_count"] == 1     # ứng viên 38đ (ứng viên 30đ đang ở interview nên giữ nguyên!)

    by_score = {c["match"]["final_score"]: c["status"] for c in data["candidates"]}
    assert by_score[85.0] == "shortlisted"
    assert by_score[62.0] == "new"        # vùng cân nhắc 50..74 giữ nguyên Mới nộp
    assert by_score[38.0] == "rejected"
    assert by_score[30.0] == "interview"  # bảo toàn quyết định thủ công trước đó của HR
