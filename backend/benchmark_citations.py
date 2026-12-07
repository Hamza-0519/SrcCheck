"""Evaluate a CiteCheck judge against fixed evidence from published papers."""

from __future__ import annotations

import argparse
import csv
import json
import os
from collections import Counter
from collections.abc import Callable
from pathlib import Path
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from backend.schemas import CitedSentence, EvidenceSet, Verdict

DATASET = Path(__file__).resolve().parents[1] / "data/test_set/real_citations.csv"
LABELS = ("SUPPORTS", "CONTRADICTS", "OVERSTATES", "NOT_MENTIONED")
REQUIRED_COLUMNS = {
    "case_id", "paper_title", "source_url", "citation_marker", "claim",
    "evidence_text", "label", "final_label", "rationale",
}


def load_cases(path: Path, reviewed_only: bool = False) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        missing = REQUIRED_COLUMNS.difference(reader.fieldnames or ())
        if missing:
            raise ValueError(f"Missing columns: {', '.join(sorted(missing))}")
        cases = []
        seen = set()
        for line_number, row in enumerate(reader, start=2):
            if None in row or any(value is None for value in row.values()):
                raise ValueError(f"Line {line_number}: wrong number of columns")
            row = {key: value.strip() for key, value in row.items()}
            if any(not row[column] for column in REQUIRED_COLUMNS - {"final_label"}):
                raise ValueError(f"Line {line_number}: empty required value")
            if row["case_id"] in seen:
                raise ValueError(f"Line {line_number}: duplicate case ID {row['case_id']}")
            if row["label"] not in LABELS or row["final_label"] not in ("", *LABELS):
                raise ValueError(f"Line {line_number}: invalid label")
            seen.add(row["case_id"])
            if row["final_label"] or not reviewed_only:
                cases.append(row)
    if not cases:
        raise ValueError("No eligible citation cases")
    return cases


def summarize(predictions: list[dict]) -> dict:
    confusion = Counter((row["expected"], row["predicted"]) for row in predictions)
    per_label = {}
    for label in LABELS:
        actual = sum(n for (gold, _), n in confusion.items() if gold == label)
        predicted = sum(n for (_, pred), n in confusion.items() if pred == label)
        correct = confusion[label, label]
        per_label[label] = {
            "cases": actual,
            "f1": 2 * correct / (actual + predicted) if actual + predicted else 0.0,
            "predictions": {pred: confusion[label, pred] for pred in (*LABELS, "CANT_TELL")},
        }
    evaluated_labels = [metrics for metrics in per_label.values() if metrics["cases"]]
    hard_negatives = per_label["NOT_MENTIONED"]["cases"]
    false_supports = confusion["NOT_MENTIONED", "SUPPORTS"]
    return {
        "cases": len(predictions),
        "reviewed_cases": sum(row["reviewed"] for row in predictions),
        "accuracy": sum(confusion[label, label] for label in LABELS) / len(predictions),
        "macro_f1": sum(m["f1"] for m in evaluated_labels) / len(evaluated_labels),
        "hard_negative_false_supports": {
            "count": false_supports,
            "total": hard_negatives,
            "rate": false_supports / hard_negatives if hard_negatives else None,
        },
        "overstatements_predicted_as_supports": confusion["OVERSTATES", "SUPPORTS"],
        "per_label": per_label,
    }


def evaluate(
    cases: list[dict[str, str]],
    judge: Callable[[CitedSentence, EvidenceSet], Verdict],
) -> list[dict]:
    from backend.schemas import CitedSentence, Evidence, EvidenceSet

    predictions = []
    for row in cases:
        case_id = row["case_id"]
        cited = CitedSentence(
            sentence_id=case_id,
            sentence=f"{row['claim']} {row['citation_marker']}",
            citation_marker=row["citation_marker"],
            reference_raw=row["paper_title"],
            paragraph_index=0,
        )
        evidence = EvidenceSet(
            sentence_id=case_id,
            evidence=[Evidence(text=row["evidence_text"], source="abstract", score=1.0)],
        )
        verdict = judge(cited, evidence)
        predictions.append({
            "case_id": case_id,
            "expected": row["final_label"] or row["label"],
            "reviewed": bool(row["final_label"]),
            "predicted": verdict.label,
            "confidence": verdict.confidence,
        })
    return predictions


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=DATASET)
    parser.add_argument("--judge", choices=("nli", "llm"), default="nli")
    parser.add_argument("--reviewed-only", action="store_true")
    parser.add_argument("--validate-only", action="store_true")
    parser.add_argument("--output", type=Path, help="Write JSON metrics and per-case predictions")
    args = parser.parse_args()
    try:
        cases = load_cases(args.data, args.reviewed_only)
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    if args.validate_only:
        distribution = dict(Counter(row["final_label"] or row["label"] for row in cases))
        print(json.dumps({"cases": len(cases), "label_counts": distribution}, indent=2))
        return

    if args.judge == "nli":
        os.environ["USE_LOCAL_COACH"] = "0"
        os.environ["NLI_USE_LLM_COACHING"] = "0"
        from backend.judge_nli import _resolve_model_source, judge_nli

        judge, model = judge_nli, str(_resolve_model_source())
    else:
        from backend.judge_llm import judge_llm
        from backend.pipeline import rate_limited

        judge, model = rate_limited(judge_llm), os.getenv("LLM_MODEL", "gpt-4o-mini")

    predictions = evaluate(cases, judge)
    report = {"judge": args.judge, "model": model, **summarize(predictions)}
    if args.output:
        report_path = args.output
        report_path.write_text(
            json.dumps({**report, "predictions": predictions}, indent=2) + "\n",
            encoding="utf-8",
        )
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
