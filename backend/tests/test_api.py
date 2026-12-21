import pytest

from app.core.models import ParsedCV, ParsedJob
from app.document import extractor
from app.matching import matcher

from .conftest import make_match


@pytest.fixture(autouse=True)
def fake_ai(monkeypatch):
    """Replace every Gemini-backed call with a deterministic fake."""
    monkeypatch.setattr(
        extractor,
        "extract_job",
        lambda text: ParsedJob(title="Parsed Title", required_skills=["Python"]),
    )
    # The CV "name" is the file's text, so tests control it via file content.
    monkeypatch.setattr(extractor, "extract_cv", lambda text: ParsedCV(full_name=text.strip()))
    # Score = length of the name, so "bbb" outranks "cc" outranks "a".
    monkeypatch.setattr(
        matcher,
        "match_cv_to_job",
        lambda cv, job: make_match(final_score=float(len(cv.full_name))),
    )


def _files(*items):
    """items: (filename, content_str) -> multipart `files` field."""
    return [("files", (name, content.encode(), "text/plain")) for name, content in items]


def _create_job(client, **payload):
    payload.setdefault("raw_text", "Need a Python dev")
    resp = client.post("/api/jobs", json=payload)
    assert resp.status_code == 200, resp.text
    return resp.json()


# ---------------------------------------------------------------- health ----

def test_health(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json() == {
        "status": "ok",
        "database_available": True,
        "embedding_model_available": False,
    }


# ------------------------------------------------------------------ jobs ----

def test_create_job_uses_parsed_title_by_default(client):
    job = _create_job(client)
    assert job["title"] == "Parsed Title"
    assert job["parsed"]["required_skills"] == ["Python"]
    assert job["candidate_count"] == 0


def test_create_job_explicit_title_wins(client):
    assert _create_job(client, title="My Title")["title"] == "My Title"


@pytest.mark.parametrize("raw", ["", "   \n "])
def test_create_job_rejects_blank_text(client, raw):
    assert client.post("/api/jobs", json={"raw_text": raw}).status_code == 400


def test_create_job_returns_502_when_extraction_fails(client, monkeypatch):
    def boom(text):
        raise RuntimeError("gemini down")

    monkeypatch.setattr(extractor, "extract_job", boom)
    resp = client.post("/api/jobs", json={"raw_text": "something"})
    assert resp.status_code == 502
    assert "gemini down" in resp.json()["detail"]


def test_create_job_from_uploaded_file(client):
    resp = client.post("/api/jobs/upload", files={"file": ("jd.txt", b"Need a dev", "text/plain")})
    assert resp.status_code == 200
    assert resp.json()["title"] == "Parsed Title"
    assert resp.json()["raw_text"] == "Need a dev"


def test_create_job_from_uploaded_image_via_ocr(client, monkeypatch):
    from app.document import ocr

    monkeypatch.setattr(ocr, "transcribe", lambda content, mime: "Tuyển Backend Python 3 năm kinh nghiệm")
    resp = client.post("/api/jobs/upload", files={"file": ("jd_poster.jpg", b"\xff\xd8\xff\xe0", "image/jpeg")})
    assert resp.status_code == 200, resp.text
    assert resp.json()["title"] == "Parsed Title"
    assert resp.json()["raw_text"] == "Tuyển Backend Python 3 năm kinh nghiệm"


def test_upload_job_rejects_unsupported_extension(client):
    resp = client.post("/api/jobs/upload", files={"file": ("jd.exe", b"x", "application/octet-stream")})
    assert resp.status_code == 400


def test_upload_job_rejects_empty_and_oversized_file(client, monkeypatch):
    empty_resp = client.post("/api/jobs/upload", files={"file": ("jd.txt", b"", "text/plain")})
    assert empty_resp.status_code == 400

    monkeypatch.setenv("UPLOAD_MAX_BYTES", "5")
    big_resp = client.post("/api/jobs/upload", files={"file": ("jd.txt", b"123456", "text/plain")})
    assert big_resp.status_code == 413


def test_list_and_get_job(client):
    created = _create_job(client)
    assert [j["id"] for j in client.get("/api/jobs").json()] == [created["id"]]
    assert client.get(f"/api/jobs/{created['id']}").json()["id"] == created["id"]


def test_get_unknown_job_is_404(client):
    assert client.get("/api/jobs/nope").status_code == 404


def test_delete_job(client):
    created = _create_job(client)
    assert client.delete(f"/api/jobs/{created['id']}").json() == {"ok": True}
    assert client.get(f"/api/jobs/{created['id']}").status_code == 404


def test_delete_unknown_job_is_404(client):
    assert client.delete("/api/jobs/nope").status_code == 404


# ------------------------------------------------------------ candidates ----

def test_upload_candidates_for_unknown_job_is_404(client):
    assert client.post("/api/jobs/nope/candidates", files=_files(("a.txt", "a"))).status_code == 404


def test_upload_candidates_returns_one_result_per_file(client):
    job = _create_job(client)
    resp = client.post(f"/api/jobs/{job['id']}/candidates", files=_files(("a.txt", "a"), ("b.txt", "bbb")))
    assert resp.status_code == 200
    body = resp.json()
    assert sorted(c["filename"] for c in body["candidates"]) == ["a.txt", "b.txt"]
    assert body["errors"] == []
    assert client.get(f"/api/jobs/{job['id']}").json()["candidate_count"] == 2


def test_upload_candidates_422_when_every_file_fails(client):
    job = _create_job(client)
    resp = client.post(f"/api/jobs/{job['id']}/candidates", files=_files(("bad.exe", "x")))
    assert resp.status_code == 422
    assert "bad.exe" in resp.json()["detail"]


def test_upload_candidates_keeps_good_files_and_reports_failed_ones(client):
    job = _create_job(client)
    resp = client.post(
        f"/api/jobs/{job['id']}/candidates", files=_files(("ok.txt", "a"), ("bad.exe", "x"))
    )
    assert resp.status_code == 200
    body = resp.json()
    assert [c["filename"] for c in body["candidates"]] == ["ok.txt"]
    assert [e["filename"] for e in body["errors"]] == ["bad.exe"]
    assert body["errors"][0]["detail"]  # human-readable reason is included


def test_upload_candidate_from_image_goes_through_ocr(client, monkeypatch):
    from app.document import ocr

    monkeypatch.setattr(ocr, "transcribe", lambda content, mime_type: "Nguyen Tu Anh")
    job = _create_job(client)
    resp = client.post(
        f"/api/jobs/{job['id']}/candidates",
        files=[("files", ("scan.png", b"\x89PNG-fake", "image/png"))],
    )
    assert resp.status_code == 200
    (cand,) = resp.json()["candidates"]
    assert cand["filename"] == "scan.png"
    assert cand["parsed"]["full_name"] == "Nguyen Tu Anh"  # fake extractor uses the OCR text


def test_failed_ocr_is_reported_per_file(client, monkeypatch):
    from app.document import ocr

    def boom(content, mime_type):
        raise RuntimeError("quota exceeded")

    monkeypatch.setattr(ocr, "transcribe", boom)
    job = _create_job(client)
    resp = client.post(
        f"/api/jobs/{job['id']}/candidates",
        files=_files(("ok.txt", "a")) + [("files", ("scan.png", b"x", "image/png"))],
    )
    body = resp.json()
    assert [c["filename"] for c in body["candidates"]] == ["ok.txt"]
    assert body["errors"][0]["filename"] == "scan.png"
    assert "quota exceeded" in body["errors"][0]["detail"]


def test_list_candidates_is_ranked_by_score(client):
    job = _create_job(client)
    client.post(
        f"/api/jobs/{job['id']}/candidates",
        files=_files(("a.txt", "a"), ("b.txt", "bbb"), ("c.txt", "cc")),
    )
    ranked = client.get(f"/api/jobs/{job['id']}/candidates").json()
    assert [c["parsed"]["full_name"] for c in ranked] == ["bbb", "cc", "a"]
    assert [c["match"]["final_score"] for c in ranked] == [3.0, 2.0, 1.0]


def test_list_candidates_for_unknown_job_is_404(client):
    assert client.get("/api/jobs/nope/candidates").status_code == 404


def test_delete_candidate(client):
    job = _create_job(client)
    (cand,) = client.post(
        f"/api/jobs/{job['id']}/candidates", files=_files(("a.txt", "a"))
    ).json()["candidates"]
    assert client.delete(f"/api/candidates/{cand['id']}").json() == {"ok": True}
    assert client.get(f"/api/jobs/{job['id']}/candidates").json() == []


def test_delete_unknown_candidate_is_404(client):
    assert client.delete("/api/candidates/nope").status_code == 404


# ---------------------------------------------------------- concurrency ----

def test_upload_handlers_are_sync_so_they_run_in_the_threadpool():
    """`async def` handlers calling blocking OpenAI/PostgreSQL code would freeze the
    whole server during an upload; plain `def` handlers run in FastAPI's threadpool."""
    import inspect

    from app.api import candidate_routes, job_routes

    assert not inspect.iscoroutinefunction(candidate_routes.upload_candidates)
    assert not inspect.iscoroutinefunction(job_routes.create_job_from_file)


def test_candidates_by_job_groups_only_managed_jobs_and_blocks_viewer(client):
    from dataclasses import replace
    from app.core.permissions import get_current_user
    from app.main import app
    from .conftest import TEST_ADMIN

    hr1 = replace(TEST_ADMIN, id="hr-1", email="hr1@example.com", role="recruiter")
    hr2 = replace(TEST_ADMIN, id="hr-2", email="hr2@example.com", role="recruiter")
    viewer = replace(TEST_ADMIN, id="viewer-1", email="v1@example.com", role="viewer")

    app.dependency_overrides[get_current_user] = lambda: hr1
    job1 = _create_job(client, title="Job HR1")
    client.post(f"/api/jobs/{job1['id']}/candidates", files=_files(("a.txt", "aaa"), ("b.txt", "b")))

    app.dependency_overrides[get_current_user] = lambda: hr2
    job2 = _create_job(client, title="Job HR2")
    client.post(f"/api/jobs/{job2['id']}/candidates", files=_files(("c.txt", "cc")))

    # HR1 chỉ nhận ứng viên của Job HR1 (đã xếp hạng giảm dần theo final_score)
    app.dependency_overrides[get_current_user] = lambda: hr1
    hr1_map = client.get("/api/candidates/by-job").json()
    assert list(hr1_map.keys()) == [job1["id"]]
    assert [c["parsed"]["full_name"] for c in hr1_map[job1["id"]]] == ["aaa", "b"]

    # Admin thấy toàn bộ các vị trí có ứng viên
    app.dependency_overrides[get_current_user] = lambda: TEST_ADMIN
    admin_map = client.get("/api/candidates/by-job").json()
    assert set(admin_map.keys()) == {job1["id"], job2["id"]}

    # Ứng viên (viewer) không được gọi endpoint tổng hợp nội bộ của HR
    app.dependency_overrides[get_current_user] = lambda: viewer
    assert client.get("/api/candidates/by-job").status_code == 403


def test_cors_preflight_allows_credentials_and_csrf_header(client):
    resp = client.options(
        "/api/jobs",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type, X-CSRF-Token",
        },
    )
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-credentials") == "true"
    allowed_headers = (resp.headers.get("access-control-allow-headers") or "").lower()
    assert "x-csrf-token" in allowed_headers
