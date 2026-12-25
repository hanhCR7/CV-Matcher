"""Unit tests cho Talent Pool & pgvector helper (`app.matching.talent_pool`)."""
from __future__ import annotations

from datetime import datetime, timezone

from app.core.models import CandidateOut, MatchResult, ParsedCV, ParsedJob
from app.matching import embeddings, talent_pool


def _make_candidate(cid: str, job_id: str, name: str, email: str, skills: list[str]) -> CandidateOut:
    return CandidateOut(
        id=cid,
        job_id=job_id,
        filename=f"{cid}.pdf",
        parsed=ParsedCV(full_name=name, email=email, skills=skills),
        match=MatchResult(embedding_score=70.0, llm_score=70.0, final_score=70.0),
        created_at=datetime.now(timezone.utc),
    )


def test_format_pgvector():
    assert talent_pool.format_pgvector([0.1, -0.25, 1.0]) == "[0.100000,-0.250000,1.000000]"


def test_rank_talent_pool_excludes_target_job_and_dedupes_email(no_embedding_model, monkeypatch):
    target_job = ParsedJob(title="Backend Engineer", required_skills=["Python", "PostgreSQL", "Docker"])
    candidates = [
        _make_candidate("c1", "job-target", "Already Applied", "same@test.com", ["Python", "PostgreSQL", "Docker"]),
        _make_candidate("c2", "job-old-1", "Dup Email", "same@test.com", ["Python", "PostgreSQL", "Docker"]),
        _make_candidate("c3", "job-old-1", "Strong Match", "strong@test.com", ["Python", "PostgreSQL", "Docker"]),
        _make_candidate("c4", "job-old-2", "Partial Match", "partial@test.com", ["Python"]),
    ]

    ranked = talent_pool.rank_talent_pool(target_job, candidates, exclude_job_id="job-target", top_k=5)
    assert [r.candidate_id for r in ranked] == ["c3", "c4"]
    assert ranked[0].similarity_score == 100.0
    assert ranked[0].matched_skills == ["Python", "PostgreSQL", "Docker"]
    assert ranked[1].similarity_score == 33.3


def test_rank_talent_pool_uses_stored_vectors(monkeypatch):
    target_job = ParsedJob(title="Backend", required_skills=["Python", "Docker"])
    c_high = _make_candidate("c1", "job-old", "High Vec", "h@test.com", ["Python"])
    c_low = _make_candidate("c2", "job-old", "Low Vec", "l@test.com", ["Python"])

    monkeypatch.setattr(embeddings, "_get_model", lambda: None)
    monkeypatch.setattr(talent_pool, "compute_job_vector", lambda job: [1.0, 0.0, 0.0])

    ranked = talent_pool.rank_talent_pool(
        target_job,
        [c_low, c_high],
        exclude_job_id="job-target",
        candidate_vectors={"c1": [1.0, 0.0, 0.0], "c2": [-1.0, 0.0, 0.0]},
    )
    assert ranked[0].candidate_id == "c1"
    assert ranked[0].similarity_score > ranked[1].similarity_score
