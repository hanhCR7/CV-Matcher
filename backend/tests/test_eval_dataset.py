"""Kiểm thử tập đánh giá CV–JD và các hàm đo (chạy offline, không cần DB/mạng)."""
from __future__ import annotations

import pytest

from eval import run_eval


@pytest.fixture(scope="module")
def dataset():
    return run_eval.load_dataset()


def test_dataset_is_valid_and_in_expected_size(dataset):
    assert run_eval.validate_dataset(dataset) == []
    assert 20 <= len(dataset["pairs"]) <= 50


def test_dataset_has_enough_examples_of_every_label(dataset):
    labels = [p["label"] for p in dataset["pairs"]]
    for lab in run_eval.LABELS:
        assert labels.count(lab) >= 5, lab


def test_dataset_models_parse(dataset):
    from app.core.models import ParsedCV, ParsedJob

    for cv in dataset["cvs"].values():
        ParsedCV.model_validate(cv)
    for job in dataset["jobs"].values():
        ParsedJob.model_validate(job)


def test_validate_dataset_reports_problems():
    bad = {"jobs": {"J": {}}, "cvs": {}, "pairs": [
        {"id": "a", "job": "J", "cv": "X", "label": "fit"},
        {"id": "a", "job": "Z", "cv": "X", "label": "great"},
    ]}
    errors = run_eval.validate_dataset(bad)
    assert len(errors) >= 4


def test_spearman_and_auc_basics():
    assert run_eval.spearman([1, 2, 3, 4], [10, 20, 30, 40]) == pytest.approx(1.0)
    assert run_eval.spearman([1, 2, 3, 4], [4, 3, 2, 1]) == pytest.approx(-1.0)
    assert run_eval.spearman([1, 1, 1], [1, 2, 3]) == 0.0
    assert run_eval.auc([80, 90], [10, 20]) == 1.0
    assert run_eval.auc([10], [10]) == 0.5
    assert run_eval.auc([], [1]) == 0.0


def test_classify_and_best_thresholds():
    assert [run_eval.classify(s, 75, 50) for s in (90, 75, 60, 50, 10)] == ["fit", "fit", "maybe", "maybe", "nofit"]
    scores = [95, 90, 60, 55, 20, 10]
    labels = ["fit", "fit", "maybe", "maybe", "nofit", "nofit"]
    acc, t_fit, t_maybe = run_eval.best_thresholds(scores, labels)
    assert acc == 1.0 and t_maybe < 55 and 60 < t_fit <= 90


def test_final_score_matches_matcher_formula():
    from app.matching import matcher

    for w in (0, 40, 100):
        assert run_eval.final_score(50.0, 80.0, w) == matcher.compute_final_score(50.0, 80.0, w)


def test_sweep_weights_prefers_the_informative_signal():
    rows = []
    for i, lab in enumerate(["fit", "fit", "maybe", "maybe", "nofit", "nofit"]):
        informative = {"fit": 90, "maybe": 60, "nofit": 20}[lab] + i  # LLM phân biệt tốt
        rows.append({"label": lab, "embedding": 50.0, "llm": float(informative)})  # embedding vô ích
    sweep = {r["weight"]: r for r in run_eval.sweep_weights(rows)}
    assert sweep[0]["spearman"] > sweep[100]["spearman"]
    assert sweep[0]["auc_fit_vs_nofit"] == 1.0 and sweep[100]["auc_fit_vs_nofit"] == 0.5


def test_offline_run_scores_every_pair_and_separates_fit_from_nofit(dataset):
    rows = run_eval.compute_scores(dataset, live=False)
    assert len(rows) == len(dataset["pairs"]) and all(r["llm"] is None for r in rows)
    summary = run_eval.summarize([r["embedding"] for r in rows], [r["label"] for r in rows])
    assert summary["auc_fit_vs_nofit"] >= 0.9  # khớp kỹ năng chính xác phải tách được fit khỏi nofit
    assert "offline" in run_eval.build_report(rows)


def test_report_with_llm_scores_contains_weight_table():
    rows = [
        {"id": str(i), "label": lab, "embedding": e, "llm": l}
        for i, (lab, e, l) in enumerate([("fit", 80, 90), ("maybe", 55, 60), ("nofit", 20, 10), ("nofit", 90, 20)])
    ]
    report = run_eval.build_report(rows)
    assert "Quét trọng số" in report and "lệch ≥ 35" in report and "90/75/50" in report


def test_mock_llm_offline_sweep_and_bilingual_coverage(dataset):
    # Kiểm tra dataset có cả mô tả tiếng Việt và tiếng Anh
    summaries = [j["summary"] for j in dataset["jobs"].values()] + [c["summary"] for c in dataset["cvs"].values()]
    assert any("Xây dựng" in s or "Kỹ sư" in s for s in summaries)
    assert any("Build" in s or "Frontend engineer" in s for s in summaries)

    rows = run_eval.compute_scores(dataset, live=False, mock_llm=True)
    assert all(r["llm"] is not None for r in rows)
    sweep = run_eval.sweep_weights(rows)
    assert [r["weight"] for r in sweep] == [0, 20, 40, 60, 80, 100]
    assert all(r["auc_fit_vs_nofit"] >= 0.95 for r in sweep)
