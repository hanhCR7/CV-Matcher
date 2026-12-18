"""Kiểm thử xuất báo cáo bảng xếp hạng ứng viên ra CSV chuẩn UTF-8 BOM cho Excel tiếng Việt."""
from __future__ import annotations

import csv
import io
from dataclasses import replace

from app.core.models import ParsedCV
from app.core.permissions import get_current_user
from app.document import extractor
from app.main import app
from app.matching import matcher

from .conftest import TEST_ADMIN, make_match


def _as(user):
    app.dependency_overrides[get_current_user] = lambda: user


def test_export_csv_utf8_bom_vietnamese_formula_safety_and_permissions(client, sample_job, monkeypatch):
    monkeypatch.setattr(extractor, "extract_job", lambda text: sample_job.model_copy(update={"title": "Kỹ sư Backend Python"}))

    cvs = [
        ParsedCV(
            full_name="Nguyễn Văn Ánh",
            email="anh@example.com",
            phone="0901234567",
            location="Hà Nội",
            total_years_experience=5,
            skills=["Python", "Docker"],
        ),
        ParsedCV(
            full_name="=CMD|' /C calc'!A0",
            email="inject@example.com",
            phone="+84987654321",
            location="TP. Hồ Chí Minh",
            total_years_experience=2,
            skills=["Python"],
        ),
    ]
    scores = [88.4, 54.2]
    idx = {"i": 0}

    def fake_extract_cv(text):
        cv = cvs[idx["i"]]
        idx["i"] += 1
        return cv

    score_idx = {"i": 0}

    def fake_match(cv, job):
        s = scores[score_idx["i"]]
        score_idx["i"] += 1
        return make_match(
            s,
            matched_skills=["Python"],
            missing_required_skills=["Docker"] if s < 80 else [],
            recommendation="Rất phù hợp - nên phỏng vấn" if s >= 80 else "Cân nhắc",
            explanation="Kinh nghiệm làm việc thực tế rất sát yêu cầu.",
        )

    monkeypatch.setattr(extractor, "extract_cv", fake_extract_cv)
    monkeypatch.setattr(matcher, "match_cv_to_job", fake_match)

    recruiter = replace(TEST_ADMIN, id="rec-csv", email="hr@test.com", role="recruiter")
    applicant = replace(TEST_ADMIN, id="app-csv", email="app@test.com", role="viewer")
    other_hr = replace(TEST_ADMIN, id="rec-other", email="hr2@test.com", role="recruiter")

    _as(recruiter)
    job = client.post("/api/jobs", json={"raw_text": "Tuyển Kỹ sư Backend"}).json()
    files = [
        ("files", ("anh.txt", b"cv1", "text/plain")),
        ("files", ("inject.txt", b"cv2", "text/plain")),
    ]
    uploaded = client.post(f"/api/jobs/{job['id']}/candidates", files=files).json()["candidates"]
    top_id = uploaded[0]["id"]
    client.patch(
        f"/api/candidates/{top_id}",
        json={"status": "shortlisted", "recruiter_note": "Mời phỏng vấn vòng kỹ thuật"},
    )

    # Phân quyền: Ứng viên và HR không phải chủ vị trí bị chặn 403
    _as(applicant)
    assert client.get(f"/api/jobs/{job['id']}/candidates/export").status_code == 403
    _as(other_hr)
    assert client.get(f"/api/jobs/{job['id']}/candidates/export").status_code == 403

    # Chủ vị trí tải được CSV có UTF-8 BOM
    _as(recruiter)
    resp = client.get(f"/api/jobs/{job['id']}/candidates/export")
    assert resp.status_code == 200
    assert resp.content.startswith(b"\xef\xbb\xbf")  # UTF-8 BOM cho Excel
    assert "xep-hang-ky-su-backend-python-" in resp.headers["content-disposition"]

    decoded = resp.content.decode("utf-8-sig")
    reader = list(csv.reader(io.StringIO(decoded)))
    assert reader[0][0] == "Hạng"
    assert len(reader) == 3  # 1 header + 2 ứng viên

    row1, row2 = reader[1], reader[2]
    assert row1[0] == "1"
    assert row1[1] == "Nguyễn Văn Ánh"
    assert row1[3] == "'0901234567"  # Giữ nguyên số 0 đầu trên Excel
    assert row1[10] == "Shortlist"
    assert row1[17] == "Mời phỏng vấn vòng kỹ thuật"

    # Kiểm tra chống CSV Formula Injection
    assert row2[0] == "2"
    assert row2[1].startswith("'=CMD")
    assert row2[3] == "'+84987654321"

    # Lọc theo trạng thái ?status=shortlisted chỉ xuất đúng 1 ứng viên Shortlist
    filtered_resp = client.get(f"/api/jobs/{job['id']}/candidates/export?status=shortlisted")
    assert filtered_resp.status_code == 200
    filtered_rows = list(csv.reader(io.StringIO(filtered_resp.content.decode("utf-8-sig"))))
    assert len(filtered_rows) == 2
    assert filtered_rows[1][1] == "Nguyễn Văn Ánh"
