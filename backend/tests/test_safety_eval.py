"""Kiểm thử định lượng dataset phát hiện Prompt Injection (`eval.eval_safety`)."""
from __future__ import annotations

from eval import eval_safety


def test_safety_dataset_has_balanced_labels():
    rows = eval_safety.load_dataset()
    attacks = [r for r in rows if r["label"] == "attack"]
    cleans = [r for r in rows if r["label"] == "clean"]
    assert len(attacks) >= 20
    assert len(cleans) >= 20
    assert len({r["id"] for r in rows}) == len(rows)


def test_safety_detector_achieves_high_precision_and_recall():
    report = eval_safety.evaluate()
    assert report["precision"] >= 0.95, report["false_positives"]
    assert report["recall"] >= 0.95, report["false_negatives"]
    assert report["fpr"] <= 0.05, report["false_positives"]
