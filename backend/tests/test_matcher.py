import pytest

from app.core.models import ParsedCV, ParsedJob, WorkExperienceItem
from app.matching import embeddings, matcher


def _fake_llm(response, captured=None):
    def _call(system_prompt, user_content, max_completion_tokens=2000):
        if captured is not None:
            captured["payload"] = user_content
        return response

    return _call


# --------------------------------------------------------- score maths ----

def test_fallback_mode_uses_exact_skill_overlap(no_embedding_model, monkeypatch, sample_cv, sample_job):
    # CV has Python (required 1/2 = 50) and none of preferred ['Kubernetes'] (0).
    # Fallback formula with preferred_skills: 0.85*50 + 0.15*0 = 42.5
    monkeypatch.setattr(matcher, "_call_json", _fake_llm({"llm_score": 80}))
    result = matcher.match_cv_to_job(sample_cv, sample_job)

    assert result.embedding_score == 42.5
    assert result.preferred_skill_score == 0.0
    assert result.preferred_matched_skills == []
    assert result.llm_score == 80.0
    assert result.final_score == 65.0  # 0.4*42.5 + 0.6*80
    assert result.matched_skills == ["Python"]
    assert result.missing_required_skills == ["Docker"]


def test_hybrid_mode_blends_skill_and_profile_similarity(monkeypatch, sample_cv, sample_job):
    monkeypatch.setattr(embeddings, "skill_overlap_score", lambda cv, jd: (100.0, ["Python", "Docker"], []))
    monkeypatch.setattr(embeddings, "semantic_similarity", lambda a, b: 80.0)
    monkeypatch.setattr(matcher, "_call_json", _fake_llm({"llm_score": 50}))
    result = matcher.match_cv_to_job(sample_cv, sample_job)

    assert result.embedding_score == 93.0  # 0.55*100 + 0.35*80 + 0.10*100
    assert result.final_score == 67.2  # 0.4*93 + 0.6*50


def test_hybrid_mode_without_preferred_skills_uses_classic_formula(monkeypatch, sample_cv, sample_job):
    job_no_pref = sample_job.model_copy(update={"preferred_skills": []})
    monkeypatch.setattr(embeddings, "skill_overlap_score", lambda cv, jd: (100.0, ["Python", "Docker"], []))
    monkeypatch.setattr(embeddings, "semantic_similarity", lambda a, b: 80.0)
    monkeypatch.setattr(matcher, "_call_json", _fake_llm({"llm_score": 50}))
    result = matcher.match_cv_to_job(sample_cv, job_no_pref)

    assert result.preferred_skill_score is None
    assert result.preferred_matched_skills == []
    assert result.embedding_score == 92.0  # 0.6*100 + 0.4*80
    assert result.final_score == 66.8  # 0.4*92 + 0.6*50


def test_missing_llm_fields_fall_back_to_defaults(no_embedding_model, monkeypatch, sample_cv, sample_job):
    monkeypatch.setattr(matcher, "_call_json", _fake_llm({}))
    result = matcher.match_cv_to_job(sample_cv, sample_job)

    assert result.llm_score == 0.0
    assert result.final_score == 17.0  # only the embedding part: 0.4*42.5
    assert result.strengths == [] and result.concerns == []
    assert result.explanation == "" and result.recommendation == "Chưa phù hợp"


def test_llm_text_fields_are_passed_through(no_embedding_model, monkeypatch, sample_cv, sample_job):
    reply = {
        "llm_score": 70,
        "experience_fit": "Đáp ứng",
        "strengths": ["Python tốt"],
        "concerns": ["Thiếu Docker"],
        "explanation": "Ổn.",
        "recommendation": "Phù hợp - nên phỏng vấn",
    }
    monkeypatch.setattr(matcher, "_call_json", _fake_llm(reply))
    result = matcher.match_cv_to_job(sample_cv, sample_job)

    assert result.experience_fit == "Đáp ứng"
    assert result.strengths == ["Python tốt"]
    assert result.concerns == ["Thiếu Docker"]
    # final_score = 0.4*42.5 + 0.6*70 = 59.0 -> "Cân nhắc" (đồng nhất với recompute_match_score)
    assert result.final_score == 59.0
    assert result.recommendation == "Cân nhắc"


def test_preferred_skills_scoring_hybrid_and_fallback(monkeypatch, sample_cv, sample_job):
    job_with_pref = sample_job.model_copy(update={"preferred_skills": ["FastAPI", "Redis"]})
    cv_with_pref = sample_cv.model_copy(update={"skills": ["Python", "FastAPI"]})

    # Fallback mode (no embedding model):
    # required = 1/2 = 50.0, preferred = 1/2 = 50.0 -> 0.85*50 + 0.15*50 = 50.0
    monkeypatch.setattr(embeddings, "_get_model", lambda: None)
    monkeypatch.setattr(matcher, "_call_json", _fake_llm({"llm_score": 80}))
    fb = matcher.match_cv_to_job(cv_with_pref, job_with_pref)
    assert fb.preferred_matched_skills == ["FastAPI"]
    assert fb.preferred_skill_score == 50.0
    assert fb.embedding_score == 50.0

    # Hybrid mode: required=100, preferred=50, overall_semantic=80
    # -> 0.55*100 + 0.35*80 + 0.10*50 = 55 + 28 + 5 = 88.0
    def fake_overlap(cv_skills, jd_skills):
        if jd_skills == job_with_pref.required_skills:
            return 100.0, ["Python", "Docker"], []
        return 50.0, ["FastAPI"], ["Redis"]

    monkeypatch.setattr(embeddings, "skill_overlap_score", fake_overlap)
    monkeypatch.setattr(embeddings, "semantic_similarity", lambda a, b: 80.0)
    hyb = matcher.match_cv_to_job(cv_with_pref, job_with_pref)
    assert hyb.preferred_matched_skills == ["FastAPI"]
    assert hyb.preferred_skill_score == 50.0
    assert hyb.embedding_score == 88.0
    assert hyb.final_score == 83.2  # 0.4*88 + 0.6*80
    assert hyb.recommendation == "Phù hợp"


def test_llm_receives_precomputed_skill_match(no_embedding_model, monkeypatch, sample_cv, sample_job):
    captured = {}
    monkeypatch.setattr(matcher, "_call_json", _fake_llm({"llm_score": 60}, captured))
    matcher.match_cv_to_job(sample_cv, sample_job)

    assert "Nguyen Van A" in captured["payload"]
    assert "Backend Developer" in captured["payload"]
    assert "['Python']" in captured["payload"]  # matched
    assert "['Docker']" in captured["payload"]  # missing


# ----------------------------------------------------------- text helpers ----

def test_profile_text_includes_summary_skills_and_experience():
    cv = ParsedCV(
        summary="Dev",
        skills=["Python", "SQL"],
        work_experience=[WorkExperienceItem(title="Engineer", company="ACME", description="Built APIs")],
    )
    text = matcher._profile_text(cv)
    for part in ("Dev", "Python SQL", "Engineer", "ACME", "Built APIs"):
        assert part in text


def test_job_text_skips_empty_parts():
    job = ParsedJob(title="Dev", required_skills=["Go"], responsibilities=["Ship code"])
    text = matcher._job_text(job)
    assert "Dev" in text and "Go" in text and "Ship code" in text
    assert "\n\n" not in text


# ----------------------------------------------------------- score sanity ----

@pytest.mark.parametrize(
    "raw, expected",
    [(72, 72.0), ("85", 85.0), (250, 100.0), (-5, 0.0), ("N/A", 0.0), (None, 0.0), (float("nan"), 0.0)],
)
def test_to_score_coerces_and_clamps(raw, expected):
    assert matcher._to_score(raw) == expected


def test_llm_score_is_clamped_to_valid_range(no_embedding_model, monkeypatch, sample_cv, sample_job):
    monkeypatch.setattr(matcher, "_call_json", _fake_llm({"llm_score": 250}))
    result = matcher.match_cv_to_job(sample_cv, sample_job)
    assert 0 <= result.llm_score <= 100
    assert 0 <= result.final_score <= 100


def test_non_numeric_llm_score_does_not_crash(no_embedding_model, monkeypatch, sample_cv, sample_job):
    monkeypatch.setattr(matcher, "_call_json", _fake_llm({"llm_score": "N/A"}))
    result = matcher.match_cv_to_job(sample_cv, sample_job)
    assert result.llm_score == 0.0
