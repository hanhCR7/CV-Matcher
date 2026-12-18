"""Kiểm thử Tính năng 5: Tùy chỉnh trọng số chấm điểm (Kỹ năng & Ngữ nghĩa vs. Đánh giá Kinh nghiệm AI) theo từng vị trí."""
from __future__ import annotations

import csv
import io
import sqlite3
from dataclasses import replace

from app.core import audit
from app.core.models import MatchResult, ParsedCV
from app.core.permissions import get_current_user
from app.document import extractor
from app.job import storage
from app.main import app
from app.matching import matcher

from .conftest import TEST_ADMIN


def _as(user):
    app.dependency_overrides[get_current_user] = lambda: user


def test_compute_and_recompute_match_score_updates_final_and_recommendation():
    base = MatchResult(
        embedding_score=95.0,
        llm_score=50.0,
        final_score=68.0,
        recommendation="Cân nhắc",
    )
    # Ưu tiên kinh nghiệm AI (20% Kỹ năng / 80% AI) -> 0.2*95 + 0.8*50 = 59.0
    exp_heavy = matcher.recompute_match_score(base, 20)
    assert exp_heavy.final_score == 59.0
    assert exp_heavy.recommendation == "Cân nhắc"

    # Ưu tiên kỹ năng cứng (80% Kỹ năng / 20% AI) -> 0.8*95 + 0.2*50 = 86.0
    skill_heavy = matcher.recompute_match_score(base, 80)
    assert skill_heavy.final_score == 86.0
    assert skill_heavy.recommendation == "Phù hợp"

    # 100% Kỹ năng -> 95.0 -> Rất phù hợp
    pure_skill = matcher.recompute_match_score(base, 100)
    assert pure_skill.final_score == 95.0
    assert pure_skill.recommendation == "Rất phù hợp"


def test_job_weights_rerank_persistence_future_uploads_csv_rbac_and_audit(client, sample_job, monkeypatch):
    monkeypatch.setattr(extractor, "extract_job", lambda text: sample_job)

    # Ứng viên A: đủ từ khóa kỹ năng (95) nhưng ít kinh nghiệm (50)
    # Ứng viên B: thiếu 1 từ khóa kỹ năng (60) nhưng kinh nghiệm sâu (90)
    # Ứng viên C (nộp sau khi HR đã đổi tỷ lệ): kỹ năng 85, kinh nghiệm 45
    profiles = [
        (ParsedCV(full_name="Ung Vien A (Fresher)", email="a@test.com", skills=["Python", "Docker"]), 95.0, 50.0),
        (ParsedCV(full_name="Ung Vien B (Senior)", email="b@test.com", skills=["Python"]), 60.0, 90.0),
        (ParsedCV(full_name="Ung Vien C (Nop Sau)", email="c@test.com", skills=["Python", "Docker"]), 85.0, 45.0),
    ]
    state = {"idx": 0, "llm_calls": 0}

    def fake_extract_cv(text):
        cv = profiles[state["idx"]][0]
        return cv

    def fake_match(cv, job):
        state["llm_calls"] += 1
        _, emb, llm = profiles[state["idx"]]
        state["idx"] += 1
        final = matcher.compute_final_score(emb, llm, matcher.DEFAULT_EMBEDDING_WEIGHT)
        return MatchResult(
            embedding_score=emb,
            llm_score=llm,
            final_score=final,
            matched_skills=cv.skills,
            recommendation=matcher._recommendation_from_score(final),
        )

    monkeypatch.setattr(extractor, "extract_cv", fake_extract_cv)
    monkeypatch.setattr(matcher, "match_cv_to_job", fake_match)

    recruiter = replace(TEST_ADMIN, id="rec-w1", email="hr@test.com", role="recruiter")
    other_hr = replace(TEST_ADMIN, id="rec-w2", email="hr2@test.com", role="recruiter")
    applicant = replace(TEST_ADMIN, id="app-w1", email="a@test.com", role="viewer")

    _as(recruiter)
    job = client.post("/api/jobs", json={"raw_text": "Backend Developer"}).json()
    job_id = job["id"]
    assert job["embedding_weight"] == 40

    # Nộp Ứng viên A và Ứng viên B ở tỷ lệ mặc định 40% Kỹ năng / 60% AI:
    # A = 0.4*95 + 0.6*50 = 68.0 | B = 0.4*60 + 0.6*90 = 78.0 -> B đang Hạng #1
    files = [
        ("files", ("a.txt", b"cva", "text/plain")),
        ("files", ("b.txt", b"cvb", "text/plain")),
    ]
    client.post(f"/api/jobs/{job_id}/candidates", files=files)
    assert state["llm_calls"] == 2

    initial_list = client.get(f"/api/jobs/{job_id}/candidates").json()
    assert initial_list[0]["parsed"]["full_name"].startswith("Ung Vien B")
    assert initial_list[0]["match"]["final_score"] == 78.0
    assert initial_list[1]["match"]["final_score"] == 68.0

    # Kiểm tra phân quyền RBAC & validation biên
    assert client.patch("/api/jobs/missing-job/weights", json={"embedding_weight": 70}).status_code == 404
    assert client.patch(f"/api/jobs/{job_id}/weights", json={"embedding_weight": -5}).status_code == 400
    assert client.patch(f"/api/jobs/{job_id}/weights", json={"embedding_weight": 105}).status_code == 400

    _as(applicant)
    assert client.patch(f"/api/jobs/{job_id}/weights", json={"embedding_weight": 80}).status_code == 403
    _as(other_hr)
    assert client.patch(f"/api/jobs/{job_id}/weights", json={"embedding_weight": 80}).status_code == 403

    # Chủ job kéo thanh gạt sang Ưu tiên kỹ năng (80% Kỹ năng / 20% AI):
    # A = 0.8*95 + 0.2*50 = 86.0 (Lên Hạng #1!) | B = 0.8*60 + 0.2*90 = 66.0 (Xuống Hạng #2!)
    _as(recruiter)
    resp = client.patch(f"/api/jobs/{job_id}/weights", json={"embedding_weight": 80})
    assert resp.status_code == 200, resp.text
    payload = resp.json()
    assert payload["job"]["embedding_weight"] == 80
    assert payload["candidates"][0]["parsed"]["full_name"].startswith("Ung Vien A")
    assert payload["candidates"][0]["match"]["final_score"] == 86.0
    assert payload["candidates"][1]["match"]["final_score"] == 66.0
    # Không tốn thêm bất kỳ lượt gọi LLM nào khi đổi tỷ lệ
    assert state["llm_calls"] == 2

    # Gửi lại đúng tỷ lệ 80 lần nữa -> không ghi trùng Audit Log
    client.patch(f"/api/jobs/{job_id}/weights", json={"embedding_weight": 80})
    w_logs = audit.list_logs(action="job.weights_change")
    assert len(w_logs) == 1
    assert "40%/60% -> 80%/20%" in w_logs[0].detail

    # Hồ sơ mới nộp sau đó (Ứng viên C: emb=85, llm=45) tự động chấm theo tỷ lệ 80/20 của vị trí:
    # C = 0.8*85 + 0.2*45 = 68 + 9 = 77.0 (chứ không phải 0.4*85 + 0.6*45 = 61.0)
    up_c = client.post(
        f"/api/jobs/{job_id}/candidates",
        files=[("files", ("c.txt", b"cvc", "text/plain"))],
    ).json()["candidates"][0]
    assert up_c["match"]["final_score"] == 77.0

    # Xuất CSV phản ánh đúng tiêu đề cột động (80%) và (20%)
    csv_resp = client.get(f"/api/jobs/{job_id}/candidates/export")
    assert csv_resp.status_code == 200
    rows = list(csv.reader(io.StringIO(csv_resp.content.decode("utf-8-sig"))))
    assert "Điểm ngữ nghĩa (80%)" in rows[0]
    assert "Điểm đánh giá AI (20%)" in rows[0]
    assert rows[1][1].startswith("Ung Vien A")  # Hạng #1 trong file Excel xuất ra


def test_legacy_jobs_table_migrates_default_embedding_weight_to_postgres(tmp_path, tmp_db):
    from scripts.migrate_sqlite_to_postgres import migrate_sqlite_to_postgres

    legacy_db = tmp_path / "legacy_jobs.db"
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
        """
    )
    conn.execute(
        "INSERT INTO jobs (id, title, raw_text, parsed_json, created_at, owner_id) VALUES (?, ?, ?, ?, ?, ?)",
        ("j-old", "Old Job", "JD", "{}", "2026-01-01T00:00:00+00:00", None),
    )
    conn.commit()
    conn.close()

    migrate_sqlite_to_postgres(legacy_db, tmp_db)

    migrated_job = storage.get_job("j-old")
    assert migrated_job is not None
    assert migrated_job.embedding_weight == 40
