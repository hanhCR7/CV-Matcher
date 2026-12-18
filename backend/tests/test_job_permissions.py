"""Phân quyền trên các API job / ứng viên."""
from __future__ import annotations

from dataclasses import replace

from app.core.models import ParsedCV
from app.core.permissions import get_current_user
from app.document import extractor
from app.main import app
from app.matching import matcher

from .conftest import TEST_ADMIN, make_match

CV_FILES = [("files", ("a.txt", b"cv", "text/plain"))]


def _fake_cv_pipeline(monkeypatch):
    monkeypatch.setattr(extractor, "extract_cv", lambda text: ParsedCV(full_name="A"))
    monkeypatch.setattr(matcher, "match_cv_to_job", lambda cv, job: make_match())


def _as(user):
    app.dependency_overrides[get_current_user] = lambda: user


def _create_job(client, sample_job, monkeypatch):
    monkeypatch.setattr(extractor, "extract_job", lambda text: sample_job)
    resp = client.post("/api/jobs", json={"raw_text": "JD"})
    assert resp.status_code == 200, resp.text
    return resp.json()


def test_jobs_require_login(client):
    app.dependency_overrides.pop(get_current_user, None)
    assert client.get("/api/jobs").status_code == 401


def test_viewer_sees_and_deletes_only_own_cvs(client, sample_job, monkeypatch):
    job = _create_job(client, sample_job, monkeypatch)
    _fake_cv_pipeline(monkeypatch)
    admin_cv = client.post(f"/api/jobs/{job['id']}/candidates", files=CV_FILES).json()["candidates"][0]

    _as(replace(TEST_ADMIN, id="v1", role="viewer"))
    assert client.get("/api/jobs").status_code == 200
    assert client.get(f"/api/jobs/{job['id']}/candidates").json() == []

    resp = client.post(f"/api/jobs/{job['id']}/candidates", files=CV_FILES)
    assert resp.status_code == 200, resp.text
    my_cv = resp.json()["candidates"][0]
    assert my_cv["owner_id"] == "v1"
    assert [c["id"] for c in client.get(f"/api/jobs/{job['id']}/candidates").json()] == [my_cv["id"]]

    assert client.post("/api/jobs", json={"raw_text": "JD"}).status_code == 403
    assert client.delete(f"/api/jobs/{job['id']}").status_code == 403
    assert client.delete(f"/api/candidates/{admin_cv['id']}").status_code == 403
    assert client.delete(f"/api/candidates/{my_cv['id']}").status_code == 200


def test_recruiter_owns_only_own_jobs(client, sample_job, monkeypatch):
    other = _create_job(client, sample_job, monkeypatch)  # do admin tạo
    _fake_cv_pipeline(monkeypatch)
    admin_cv = client.post(f"/api/jobs/{other['id']}/candidates", files=CV_FILES).json()["candidates"][0]

    recruiter = replace(TEST_ADMIN, id="r1", role="recruiter")
    _as(recruiter)
    mine = _create_job(client, sample_job, monkeypatch)
    assert mine["owner_id"] == "r1"
    assert client.delete(f"/api/jobs/{other['id']}").status_code == 403

    # Trên job của người khác: recruiter cũng chỉ thấy và xóa được CV mình tải lên
    assert client.get(f"/api/jobs/{other['id']}/candidates").json() == []
    my_cv = client.post(f"/api/jobs/{other['id']}/candidates", files=CV_FILES).json()["candidates"][0]
    assert [c["id"] for c in client.get(f"/api/jobs/{other['id']}/candidates").json()] == [my_cv["id"]]
    assert client.delete(f"/api/candidates/{admin_cv['id']}").status_code == 403
    assert client.delete(f"/api/candidates/{my_cv['id']}").status_code == 200

    # Admin (chủ job) thấy và xóa được cả CV của người khác
    _as(TEST_ADMIN)
    r2_cv = client.post(f"/api/jobs/{mine['id']}/candidates", files=CV_FILES).json()["candidates"][0]
    _as(recruiter)
    assert [c["id"] for c in client.get(f"/api/jobs/{mine['id']}/candidates").json()] == [r2_cv["id"]]
    assert client.delete(f"/api/candidates/{r2_cv['id']}").status_code == 200
    assert client.delete(f"/api/jobs/{mine['id']}").status_code == 200
