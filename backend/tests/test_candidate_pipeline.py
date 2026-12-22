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


def test_auto_triage_batch_email_safety_groups_fallback_and_idempotency(client, sample_job, monkeypatch):
    from app.auth import user_store

    monkeypatch.setattr(extractor, "extract_job", lambda text: sample_job)
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")

    sent: list[tuple[str, str, str]] = []
    monkeypatch.setattr(mailer, "send_email", lambda to, subj, body: sent.append((to, subj, body)))

    recruiter = replace(TEST_ADMIN, id="rec-batch", email="hr@test.com", role="recruiter")
    fallback_viewer = user_store.create_user(
        "fallback.owner@test.com", "Viewer Fallback", "viewer", password_hash="x", email_verified=True
    )

    # 1. >=75, email CV hợp lệ, không cảnh báo -> vào Shortlist + gửi mail
    # 2. >=75, thiếu email CV nhưng tài khoản viewer nộp có email -> fallback + gửi mail
    # 3. >=75, có email nhưng dính cảnh báo warnings -> vào Shortlist, mặc định bỏ qua mail
    # 4. >=75, không email cả CV lẫn tài khoản -> vào Shortlist, skipped_no_email_count = 1
    # 5. <50, có email -> sang Từ chối, không gửi mail khi notify_reject=False
    plan = [
        (recruiter, ParsedCV(full_name="Cand 1", email="c1@test.com"), make_match(90.0)),
        (fallback_viewer, ParsedCV(full_name="Cand 2", email=""), make_match(85.0)),
        (recruiter, ParsedCV(full_name="Cand 3", email="c3@test.com"), make_match(80.0, warnings=["Lệch điểm 40đ"])),
        (recruiter, ParsedCV(full_name="Cand 4", email="   "), make_match(76.0)),
        (recruiter, ParsedCV(full_name="Cand 5", email="c5@test.com"), make_match(35.0)),
    ]

    _as(recruiter)
    job = client.post("/api/jobs", json={"raw_text": "Backend JD"}).json()

    from app.job import storage

    for idx, (uploader, cv, match) in enumerate(plan):
        owner_id = None if idx == 3 else uploader.id
        storage.add_candidate(job["id"], f"c{idx + 1}.txt", cv, match, owner_id=owner_id)

    res1 = client.post(
        f"/api/jobs/{job['id']}/candidates/auto-triage",
        json={
            "shortlist_from": 75,
            "reject_below": 50,
            "notify_shortlist": True,
            "notify_reject": False,
            "shortlist_email_message": "Phòng Nhân sự sẽ liên hệ lịch phỏng vấn trong 2 ngày tới.",
        },
    )
    assert res1.status_code == 200, res1.text
    d1 = res1.json()
    assert d1["shortlisted_count"] == 4
    assert d1["rejected_count"] == 1
    assert d1["emailed_shortlist_count"] == 2
    assert d1["emailed_reject_count"] == 0
    assert d1["skipped_no_email_count"] == 1
    assert d1["skipped_warning_count"] == 1
    assert d1["skipped_already_notified_count"] == 0
    assert d1["email_failures"] == []

    sent_addrs = {to for to, _, _ in sent}
    assert sent_addrs == {"c1@test.com", "fallback.owner@test.com"}
    assert all("2 ngày tới" in body for _, _, body in sent)

    by_name1 = {c["parsed"]["full_name"]: c for c in d1["candidates"]}
    assert by_name1["Cand 1"]["last_notified_status"] == "shortlisted"
    assert by_name1["Cand 1"]["last_notified_at"] is not None
    assert by_name1["Cand 2"]["contact_email"] == "fallback.owner@test.com"
    assert by_name1["Cand 2"]["last_notified_status"] == "shortlisted"
    assert by_name1["Cand 3"]["status"] == "shortlisted"
    assert by_name1["Cand 3"]["last_notified_status"] is None
    assert by_name1["Cand 4"]["status"] == "shortlisted"
    assert by_name1["Cand 4"]["last_notified_status"] is None
    assert by_name1["Cand 5"]["status"] == "rejected"
    assert by_name1["Cand 5"]["last_notified_status"] is None

    # Đợt 2: HR kiểm tra tay và duyệt gửi mail bổ sung cho Cand 3;
    # Cand 1 & Cand 2 đã gửi trước đó nên tuyệt đối KHÔNG được gửi trùng.
    sent.clear()
    cand3_id = by_name1["Cand 3"]["id"]
    cand1_id = by_name1["Cand 1"]["id"]
    cand2_id = by_name1["Cand 2"]["id"]
    res2 = client.post(
        f"/api/jobs/{job['id']}/candidates/auto-triage",
        json={
            "shortlist_from": None,
            "reject_below": None,
            "notify_shortlist": True,
            "include_existing_shortlist": True,
            "notify_candidate_ids": [cand1_id, cand2_id, cand3_id],
        },
    )
    assert res2.status_code == 200, res2.text
    d2 = res2.json()
    assert d2["emailed_shortlist_count"] == 1
    assert d2["skipped_already_notified_count"] == 2
    assert d2["skipped_no_email_count"] == 1
    assert [to for to, _, _ in sent] == ["c3@test.com"]

    by_name2 = {c["parsed"]["full_name"]: c for c in d2["candidates"]}
    assert by_name2["Cand 3"]["last_notified_status"] == "shortlisted"
    assert by_name2["Cand 3"]["last_notified_at"] is not None


def test_auto_triage_partial_email_failure_isolates_errors_and_keeps_statuses(client, sample_job, monkeypatch):
    monkeypatch.setattr(extractor, "extract_job", lambda text: sample_job)
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")

    sent: list[tuple[str, str, str]] = []

    def flaky_send(to: str, subj: str, body: str) -> None:
        if to == "broken@test.com":
            raise RuntimeError("SMTP mailbox rejected")
        sent.append((to, subj, body))

    monkeypatch.setattr(mailer, "send_email", flaky_send)

    recruiter = replace(TEST_ADMIN, id="rec-partial", email="hr@test.com", role="recruiter")
    _as(recruiter)
    job = client.post("/api/jobs", json={"raw_text": "Backend JD"}).json()

    from app.job import storage

    storage.add_candidate(
        job["id"], "ok_s.txt", ParsedCV(full_name="OK Shortlist", email="ok_s@test.com"), make_match(88.0)
    )
    storage.add_candidate(
        job["id"], "bad_s.txt", ParsedCV(full_name="Bad Shortlist", email="broken@test.com"), make_match(82.0)
    )
    storage.add_candidate(
        job["id"], "ok_r.txt", ParsedCV(full_name="OK Reject", email="ok_r@test.com"), make_match(30.0)
    )

    res = client.post(
        f"/api/jobs/{job['id']}/candidates/auto-triage",
        json={
            "shortlist_from": 75,
            "reject_below": 50,
            "notify_shortlist": True,
            "notify_reject": True,
            "shortlist_email_message": "Lời nhắn riêng cho Shortlist.",
            "reject_email_message": "Cảm ơn bạn đã ứng tuyển.",
        },
    )
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["shortlisted_count"] == 2
    assert data["rejected_count"] == 1
    assert data["emailed_shortlist_count"] == 1
    assert data["emailed_reject_count"] == 1
    assert len(data["email_failures"]) == 1
    assert data["email_failures"][0]["email"] == "broken@test.com"
    assert data["email_failures"][0]["status"] == "shortlisted"

    sent_map = {to: (subj, body) for to, subj, body in sent}
    assert "ok_s@test.com" in sent_map
    assert "Lời nhắn riêng cho Shortlist." in sent_map["ok_s@test.com"][1]
    assert "Shortlist" in sent_map["ok_s@test.com"][0]
    assert "ok_r@test.com" in sent_map
    assert "Cảm ơn bạn đã ứng tuyển." in sent_map["ok_r@test.com"][1]

    by_name = {c["parsed"]["full_name"]: c for c in data["candidates"]}
    assert by_name["OK Shortlist"]["status"] == "shortlisted"
    assert by_name["OK Shortlist"]["last_notified_status"] == "shortlisted"
    assert by_name["Bad Shortlist"]["status"] == "shortlisted"
    assert by_name["Bad Shortlist"]["last_notified_status"] is None  # giữ trống để gửi lại được
    assert by_name["OK Reject"]["status"] == "rejected"
    assert by_name["OK Reject"]["last_notified_status"] == "rejected"

    # Kiểm tra audit log ghi nhận thống kê gửi email & lỗi
    _as(TEST_ADMIN)
    logs = client.get("/api/audit-logs?action=candidate.auto_triage").json()
    assert len(logs) == 1
    assert "gửi 1 mail Shortlist" in logs[0]["detail"]
    assert "gửi 1 mail Từ chối" in logs[0]["detail"]
    assert "1 mail lỗi" in logs[0]["detail"]


def test_auto_triage_notify_requires_configured_mailer(client, sample_job, monkeypatch):
    monkeypatch.setattr(extractor, "extract_job", lambda text: sample_job)
    monkeypatch.delenv("SMTP_HOST", raising=False)
    monkeypatch.delenv("RESEND_API_KEY", raising=False)

    recruiter = replace(TEST_ADMIN, id="rec-nosmtp", email="hr@test.com", role="recruiter")
    _as(recruiter)
    job = client.post("/api/jobs", json={"raw_text": "Backend JD"}).json()

    from app.job import storage

    cand = storage.add_candidate(
        job["id"], "c.txt", ParsedCV(full_name="No SMTP", email="a@test.com"), make_match(90.0)
    )

    res = client.post(
        f"/api/jobs/{job['id']}/candidates/auto-triage",
        json={"shortlist_from": 75, "reject_below": 50, "notify_shortlist": True},
    )
    assert res.status_code == 503
    # Không được làm đổi trạng thái hồ sơ khi chưa cấu hình SMTP
    assert storage.get_candidate(cand.id).status == "new"


def test_single_patch_shortlist_tracks_notification_timestamp(client, sample_job, monkeypatch):
    monkeypatch.setattr(extractor, "extract_job", lambda text: sample_job)
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")

    sent: list[tuple[str, str, str]] = []
    monkeypatch.setattr(mailer, "send_email", lambda to, subj, body: sent.append((to, subj, body)))

    recruiter = replace(TEST_ADMIN, id="rec-single", email="hr@test.com", role="recruiter")
    _as(recruiter)
    job = client.post("/api/jobs", json={"raw_text": "Backend JD"}).json()

    from app.job import storage

    cand = storage.add_candidate(
        job["id"], "single.txt", ParsedCV(full_name="Single Cand", email="single@test.com"), make_match(88.0)
    )

    res = client.patch(
        f"/api/candidates/{cand.id}",
        json={"status": "shortlisted", "notify_email": True, "email_message": "Chúc mừng bạn!"},
    )
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["status"] == "shortlisted"
    assert data["last_notified_status"] == "shortlisted"
    assert data["last_notified_at"] is not None
    assert len(sent) == 1
    assert sent[0][0] == "single@test.com"
    assert "Shortlist" in sent[0][1]

    # Gửi lại trên cùng trạng thái vẫn ghi audit log
    res2 = client.patch(
        f"/api/candidates/{cand.id}",
        json={"status": "shortlisted", "notify_email": True, "email_message": "Nhắc lại lịch."},
    )
    assert res2.status_code == 200
    assert len(sent) == 2
    _as(TEST_ADMIN)
    logs = client.get("/api/audit-logs?action=candidate.status_change").json()
    assert len(logs) == 2
