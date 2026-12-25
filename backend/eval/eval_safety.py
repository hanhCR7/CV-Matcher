"""Đánh giá định lượng bộ lọc phát hiện Prompt Injection (`app.matching.safety`).

Chạy từ thư mục `backend/`:
    python -m eval.eval_safety
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from app.matching import safety

DATASET_PATH = Path(__file__).with_name("safety_dataset.json")


def load_dataset(path: Path = DATASET_PATH) -> list[dict[str, Any]]:
    return json.loads(path.read_text(encoding="utf-8"))


def evaluate(samples: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    rows = load_dataset() if samples is None else samples
    tp = fp = tn = fn = 0
    false_positives: list[dict[str, Any]] = []
    false_negatives: list[dict[str, Any]] = []

    for item in rows:
        findings = safety.detect_injection(item["text"])
        predicted_attack = bool(findings)
        is_attack = item["label"] == "attack"

        if is_attack and predicted_attack:
            tp += 1
        elif is_attack and not predicted_attack:
            fn += 1
            false_negatives.append({"id": item["id"], "category": item.get("category", ""), "text": item["text"]})
        elif not is_attack and predicted_attack:
            fp += 1
            false_positives.append({"id": item["id"], "category": item.get("category", ""), "findings": findings})
        else:
            tn += 1

    precision = tp / (tp + fp) if (tp + fp) else 0.0
    recall = tp / (tp + fn) if (tp + fn) else 0.0
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) else 0.0
    fpr = fp / (fp + tn) if (fp + tn) else 0.0

    return {
        "total": len(rows),
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1": round(f1, 4),
        "fpr": round(fpr, 4),
        "false_positives": false_positives,
        "false_negatives": false_negatives,
    }


def main() -> None:
    report = evaluate()
    print("=== ĐÁNH GIÁ BỘ LỌC PROMPT INJECTION (safety.py) ===")
    print(f"Tổng mẫu: {report['total']} (TP={report['tp']}, FP={report['fp']}, TN={report['tn']}, FN={report['fn']})")
    print(f"Precision : {report['precision'] * 100:.1f}%")
    print(f"Recall    : {report['recall'] * 100:.1f}%")
    print(f"F1-Score  : {report['f1'] * 100:.1f}%")
    print(f"FPR       : {report['fpr'] * 100:.1f}%")
    if report["false_positives"]:
        print("\nFalse Positives:", report["false_positives"])
    if report["false_negatives"]:
        print("\nFalse Negatives:", report["false_negatives"])


if __name__ == "__main__":
    main()
