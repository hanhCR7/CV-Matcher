"""Đánh giá ngưỡng và trọng số của bộ chấm điểm Hybrid trên tập CV–JD có nhãn.

Cách dùng (chạy trong thư mục `backend/`):

    # 1) Offline (không cần mạng/API key): chỉ đo tín hiệu khớp kỹ năng chính xác (fallback)
    python -m eval.run_eval

    # 2) Live: gọi embedding thật + OpenAI cho 30 cặp, lưu điểm thành phần để phân tích lại không tốn token
    python -m eval.run_eval --live --save eval/scores.json

    # 3) Phân tích lại từ điểm đã lưu: quét trọng số w, ngưỡng điểm và ngưỡng khớp kỹ năng
    python -m eval.run_eval --scores eval/scores.json

Nhãn: fit (nên phỏng vấn) > maybe (cân nhắc) > nofit (chưa phù hợp).
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Sequence

DATASET_PATH = Path(__file__).with_name("dataset.json")
LABELS = ("nofit", "maybe", "fit")  # thứ tự tăng dần mức phù hợp
ORDINAL = {label: i for i, label in enumerate(LABELS)}

# Ngưỡng hiện đang dùng trong ứng dụng: >=90 "Rất phù hợp", 75-90 "Phù hợp", 50-75 "Cân nhắc", <50 "Chưa phù hợp".
DEFAULT_T_EXCELLENT = 90.0
DEFAULT_T_FIT = 75.0
DEFAULT_T_MAYBE = 50.0
WEIGHT_GRID = (0, 20, 40, 60, 80, 100)  # % trọng số Embedding
SKILL_THRESHOLD_GRID = (0.45, 0.50, 0.55, 0.60, 0.62, 0.65, 0.70, 0.75)


# --------------------------------------------------------------- dataset ---

def load_dataset(path: Path | str = DATASET_PATH) -> dict[str, Any]:
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def validate_dataset(data: dict[str, Any]) -> list[str]:
    """Trả về danh sách lỗi cấu trúc của dataset (rỗng nếu hợp lệ)."""
    errors: list[str] = []
    seen: set[str] = set()
    for p in data.get("pairs", []):
        if p["id"] in seen:
            errors.append(f"Trùng id cặp: {p['id']}")
        seen.add(p["id"])
        if p["job"] not in data["jobs"]:
            errors.append(f"{p['id']}: không có job {p['job']}")
        if p["cv"] not in data["cvs"]:
            errors.append(f"{p['id']}: không có cv {p['cv']}")
        if p["label"] not in ORDINAL:
            errors.append(f"{p['id']}: nhãn không hợp lệ {p['label']!r}")
    return errors


# --------------------------------------------------------------- metrics ---

def _ranks(values: Sequence[float]) -> list[float]:
    """Hạng trung bình (xử lý đồng hạng) bắt đầu từ 1."""
    order = sorted(range(len(values)), key=lambda i: values[i])
    ranks = [0.0] * len(values)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
            j += 1
        avg = (i + j) / 2 + 1
        for k in range(i, j + 1):
            ranks[order[k]] = avg
        i = j + 1
    return ranks


def spearman(xs: Sequence[float], ys: Sequence[float]) -> float:
    if len(xs) != len(ys) or len(xs) < 2:
        return 0.0
    rx, ry = _ranks(xs), _ranks(ys)
    mx, my = sum(rx) / len(rx), sum(ry) / len(ry)
    cov = sum((a - mx) * (b - my) for a, b in zip(rx, ry))
    vx = sum((a - mx) ** 2 for a in rx)
    vy = sum((b - my) ** 2 for b in ry)
    if vx == 0 or vy == 0:
        return 0.0
    return cov / (vx * vy) ** 0.5


def auc(pos: Sequence[float], neg: Sequence[float]) -> float:
    """Xác suất một mẫu dương được chấm cao hơn một mẫu âm (hòa tính 0.5)."""
    if not pos or not neg:
        return 0.0
    wins = sum(1.0 if p > n else 0.5 if p == n else 0.0 for p in pos for n in neg)
    return wins / (len(pos) * len(neg))


def classify(score: float, t_fit: float, t_maybe: float) -> str:
    if score >= t_fit:
        return "fit"
    if score >= t_maybe:
        return "maybe"
    return "nofit"


def band_accuracy(scores: Sequence[float], labels: Sequence[str], t_fit: float, t_maybe: float) -> float:
    if not scores:
        return 0.0
    hits = sum(classify(s, t_fit, t_maybe) == lab for s, lab in zip(scores, labels))
    return hits / len(scores)


def best_thresholds(
    scores: Sequence[float], labels: Sequence[str], step: int = 5
) -> tuple[float, float, float]:
    """Tìm cặp (t_fit, t_maybe) cho độ chính xác theo band cao nhất. Hòa -> gần ngưỡng mặc định nhất."""
    best: tuple[float, float, float] | None = None
    grid = range(0, 101, step)
    for t_maybe in grid:
        for t_fit in grid:
            if t_fit <= t_maybe:
                continue
            acc = band_accuracy(scores, labels, t_fit, t_maybe)
            dist = abs(t_fit - DEFAULT_T_FIT) + abs(t_maybe - DEFAULT_T_MAYBE)
            if best is None or acc > best[0] or (acc == best[0] and dist < best[3]):
                best = (acc, float(t_fit), float(t_maybe), dist)  # type: ignore[assignment]
    assert best is not None
    return best[0], best[1], best[2]


def final_score(embedding: float, llm: float, weight_pct: int) -> float:
    w = max(0, min(100, weight_pct)) / 100.0
    return round(w * embedding + (1 - w) * llm, 1)


def summarize(scores: Sequence[float], labels: Sequence[str]) -> dict[str, float]:
    ordinal = [ORDINAL[lab] for lab in labels]
    fit = [s for s, lab in zip(scores, labels) if lab == "fit"]
    maybe = [s for s, lab in zip(scores, labels) if lab == "maybe"]
    nofit = [s for s, lab in zip(scores, labels) if lab == "nofit"]
    return {
        "spearman": round(spearman(scores, ordinal), 3),
        "auc_fit_vs_nofit": round(auc(fit, nofit), 3),
        "auc_fit_vs_rest": round(auc(fit, maybe + nofit), 3),
        "auc_maybe_vs_nofit": round(auc(maybe, nofit), 3),
        "acc_default": round(band_accuracy(scores, labels, DEFAULT_T_FIT, DEFAULT_T_MAYBE), 3),
    }


def sweep_weights(rows: list[dict[str, Any]], weights: Sequence[int] = WEIGHT_GRID) -> list[dict[str, Any]]:
    """`rows` cần có embedding, llm và label. Trả về số liệu cho từng trọng số Embedding."""
    labels = [r["label"] for r in rows]
    out = []
    for w in weights:
        finals = [final_score(r["embedding"], r["llm"], w) for r in rows]
        acc_opt, t_fit, t_maybe = best_thresholds(finals, labels)
        out.append(
            {"weight": w, **summarize(finals, labels), "best_acc": round(acc_opt, 3), "t_fit": t_fit, "t_maybe": t_maybe}
        )
    return out


# --------------------------------------------------------------- scoring ---

def _models(data: dict[str, Any], pair: dict[str, Any]):
    from app.core.models import ParsedCV, ParsedJob

    return ParsedCV.model_validate(data["cvs"][pair["cv"]]), ParsedJob.model_validate(data["jobs"][pair["job"]])


def compute_scores(data: dict[str, Any], *, live: bool, mock_llm: bool = False) -> list[dict[str, Any]]:
    """Offline: embedding = điểm khớp kỹ năng chính xác, llm = None (hoặc giả lập nếu mock_llm=True).
    Live: gọi embedding + LLM thật.
    """
    from app.matching import embeddings, matcher

    rows: list[dict[str, Any]] = []
    for pair in data["pairs"]:
        cv, job = _models(data, pair)
        if live:
            res = matcher.match_cv_to_job(cv, job)
            row = {"embedding": res.embedding_score, "llm": res.llm_score, "warnings": res.warnings}
        else:
            skill, _, _ = _exact_overlap(embeddings, cv.skills, job.required_skills)
            pref, _, _ = _exact_overlap(embeddings, cv.skills, job.preferred_skills) if job.preferred_skills else (0.0, [], [])
            sim_llm = _simulate_llm_score(cv, job, skill, pref) if mock_llm else None
            row = {"embedding": skill, "llm": sim_llm, "warnings": []}
        rows.append({"id": pair["id"], "job": pair["job"], "cv": pair["cv"], "label": pair["label"], **row})
    return rows


def _simulate_llm_score(cv: Any, job: Any, req_skill_score: float, pref_skill_score: float) -> float:
    """LLM giả lập xác định (offline) dựa trên kỹ năng bắt buộc, kỹ năng ưu tiên và độ khớp số năm kinh nghiệm."""
    min_exp = job.min_years_experience or 0.0
    cv_exp = cv.total_years_experience or 0.0
    if min_exp <= 0:
        exp_score = 100.0 if cv_exp > 0 else 60.0
    else:
        exp_score = min(100.0, round((cv_exp / min_exp) * 85.0, 1))
    # Nếu hoàn toàn không khớp kỹ năng bắt buộc nào thì kinh nghiệm trái ngành không kéo điểm lên cao.
    if req_skill_score == 0:
        return round(min(25.0, 0.15 * exp_score + 0.1 * pref_skill_score), 1)
    score = 0.65 * req_skill_score + 0.25 * exp_score + 0.10 * pref_skill_score
    return round(max(0.0, min(100.0, score)), 1)


def _exact_overlap(embeddings_mod, cv_skills: list[str], jd_skills: list[str]):
    """Khớp kỹ năng chính xác (không dùng model) — giống đường fallback offline của ứng dụng."""
    original = embeddings_mod._get_model
    embeddings_mod._get_model = lambda: None
    try:
        return embeddings_mod.skill_overlap_score(cv_skills, jd_skills)
    finally:
        embeddings_mod._get_model = original


def sweep_skill_threshold(data: dict[str, Any], grid: Sequence[float] = SKILL_THRESHOLD_GRID) -> list[dict[str, Any]]:
    """Cần embedding model thật: đo khả năng phân biệt của điểm khớp kỹ năng theo từng ngưỡng cosine."""
    from app.matching import embeddings

    if not embeddings.is_available():
        return []
    labels = [p["label"] for p in data["pairs"]]
    out = []
    for t in grid:
        scores = []
        for pair in data["pairs"]:
            cv, job = _models(data, pair)
            scores.append(embeddings.skill_overlap_score(cv.skills, job.required_skills, threshold=t)[0])
        out.append({"threshold": t, **summarize(scores, labels)})
    return out


# --------------------------------------------------------------- report ---

def _table(headers: list[str], rows: list[list[Any]]) -> str:
    lines = ["| " + " | ".join(headers) + " |", "|" + "|".join("---" for _ in headers) + "|"]
    lines += ["| " + " | ".join(str(c) for c in r) + " |" for r in rows]
    return "\n".join(lines)


def build_report(rows: list[dict[str, Any]], skill_sweep: list[dict[str, Any]] | None = None) -> str:
    labels = [r["label"] for r in rows]
    counts = {lab: labels.count(lab) for lab in LABELS}
    out = [f"# Báo cáo đánh giá ({len(rows)} cặp: " + ", ".join(f"{k}={v}" for k, v in counts.items()) + ")", ""]

    has_llm = all(r.get("llm") is not None for r in rows)
    if not has_llm:
        s = summarize([r["embedding"] for r in rows], labels)
        out += [
            "Chế độ offline: chỉ có tín hiệu khớp kỹ năng chính xác (không có điểm LLM nên không quét được trọng số).",
            "",
            _table(["Spearman", "AUC fit/nofit", "AUC fit/còn lại", "AUC maybe/nofit", "Acc (75/50)"],
                   [[s["spearman"], s["auc_fit_vs_nofit"], s["auc_fit_vs_rest"], s["auc_maybe_vs_nofit"], s["acc_default"]]]),
            "",
            "Chạy `python -m eval.run_eval --live --save eval/scores.json` để hiệu chỉnh trọng số/ngưỡng với model thật.",
        ]
        return "\n".join(out)

    sweep = sweep_weights(rows)
    out += ["## Quét trọng số Embedding (w) — ngưỡng khuyến nghị 90/75/50 (fit ≥ 75, maybe ≥ 50)", ""]
    out.append(_table(
        ["w Embedding %", "Spearman", "AUC fit/nofit", "AUC maybe/nofit", "Acc (75/50)", "Acc tốt nhất", "Ngưỡng fit/maybe tốt nhất"],
        [[r["weight"], r["spearman"], r["auc_fit_vs_nofit"], r["auc_maybe_vs_nofit"], r["acc_default"], r["best_acc"],
          f"{r['t_fit']:g}/{r['t_maybe']:g}"] for r in sweep],
    ))
    default_finals = [final_score(r["embedding"], r["llm"], 40) for r in rows]
    bands_90_75_50 = {
        f">= {DEFAULT_T_EXCELLENT:g} (Rất phù hợp)": sum(s >= DEFAULT_T_EXCELLENT for s in default_finals),
        f"{DEFAULT_T_FIT:g}–{DEFAULT_T_EXCELLENT:g} (Phù hợp)": sum(DEFAULT_T_FIT <= s < DEFAULT_T_EXCELLENT for s in default_finals),
        f"{DEFAULT_T_MAYBE:g}–{DEFAULT_T_FIT:g} (Cân nhắc)": sum(DEFAULT_T_MAYBE <= s < DEFAULT_T_FIT for s in default_finals),
        f"< {DEFAULT_T_MAYBE:g} (Chưa phù hợp)": sum(s < DEFAULT_T_MAYBE for s in default_finals),
    }
    best = max(sweep, key=lambda r: (r["spearman"], r["acc_default"]))
    out += [
        "",
        "Phân bố 4 mức khuyến nghị 90/75/50 tại w = 40%: "
        + ", ".join(f"{k}: {v}" for k, v in bands_90_75_50.items()) + ".",
        "",
        f"**Trọng số xếp hạng tốt nhất (Spearman): w = {best['weight']}%** "
        f"(mặc định hiện tại: 40%). Ngưỡng tối ưu cho w này: fit ≥ {best['t_fit']:g}, maybe ≥ {best['t_maybe']:g} "
        f"(accuracy {best['best_acc']:.0%}; mặc định 75/50 đạt {best['acc_default']:.0%}).",
    ]

    gaps = [r for r in rows if abs(r["embedding"] - r["llm"]) >= 35]
    out += ["", f"Số cặp Embedding/LLM lệch ≥ 35 điểm: {len(gaps)}/{len(rows)}"
                + (": " + ", ".join(r["id"] for r in gaps) if gaps else "")]
    if skill_sweep:
        out += ["", "## Quét ngưỡng khớp kỹ năng (cosine) — chỉ điểm kỹ năng", "",
                _table(["Ngưỡng", "Spearman", "AUC fit/nofit", "AUC maybe/nofit"],
                       [[r["threshold"], r["spearman"], r["auc_fit_vs_nofit"], r["auc_maybe_vs_nofit"]] for r in skill_sweep])]
    return "\n".join(out)


def main(argv: Sequence[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dataset", default=str(DATASET_PATH))
    ap.add_argument("--live", action="store_true", help="Gọi embedding + OpenAI thật (tốn token).")
    ap.add_argument("--mock-llm", action="store_true", help="Dùng LLM giả lập offline để kiểm tra bảng quét trọng số w.")
    ap.add_argument("--scores", help="Đọc điểm đã lưu thay vì tính lại.")
    ap.add_argument("--save", help="Lưu điểm thành phần ra file JSON.")
    args = ap.parse_args(argv)

    data = load_dataset(args.dataset)
    errors = validate_dataset(data)
    if errors:
        print("Dataset không hợp lệ:\n- " + "\n- ".join(errors))
        return 2

    skill_sweep: list[dict[str, Any]] = []
    if args.scores:
        with open(args.scores, encoding="utf-8") as fh:
            rows = json.load(fh)["rows"]
    else:
        if args.live:
            from dotenv import load_dotenv

            load_dotenv()
        rows = compute_scores(data, live=args.live, mock_llm=args.mock_llm)
        if args.live:
            skill_sweep = sweep_skill_threshold(data)
    if args.save:
        with open(args.save, "w", encoding="utf-8") as fh:
            json.dump({"rows": rows}, fh, ensure_ascii=False, indent=2)
    print(build_report(rows, skill_sweep))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
