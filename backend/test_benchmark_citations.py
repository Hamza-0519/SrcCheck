from collections import Counter
from types import SimpleNamespace

import pytest

from backend.benchmark_citations import DATASET, LABELS, evaluate, load_cases, summarize


def test_shipped_cases_cover_each_label_for_each_paper():
    cases = load_cases(DATASET)
    assert len({case["source_url"] for case in cases}) == 8
    assert Counter(case["label"] for case in cases) == dict.fromkeys(LABELS, 8)
    for source_url in {case["source_url"] for case in cases}:
        paper_cases = [case for case in cases if case["source_url"] == source_url]
        assert {case["label"] for case in paper_cases} == set(LABELS)
        assert len({case["evidence_text"] for case in paper_cases}) == 1


def test_reviewed_only_excludes_provisional_annotations(tmp_path):
    data = tmp_path / "test_set.csv"
    data.write_text(
        "case_id,paper_title,source_url,citation_marker,claim,evidence_text,"
        "label,final_label,rationale\n"
        "a,Title,https://example.com,[1],Claim,Evidence,SUPPORTS,,Rationale\n"
        "b,Title,https://example.com,[1],Claim,Evidence,SUPPORTS,OVERSTATES,Rationale\n",
        encoding="utf-8",
    )
    assert [case["case_id"] for case in load_cases(data, reviewed_only=True)] == ["b"]


def test_scoring_preserves_abstentions_and_uses_reviewed_labels():
    cases = load_cases(DATASET)[:4]
    cases[1]["final_label"] = "OVERSTATES"
    labels = iter(("SUPPORTS", "SUPPORTS", "CANT_TELL", "NOT_MENTIONED"))

    def mock_judge(cited, evidence):
        assert cited.sentence_id == evidence.sentence_id
        assert cited.sentence.endswith(cited.citation_marker)
        assert evidence.evidence[0].text
        return SimpleNamespace(label=next(labels), confidence=0.8)

    result = summarize(evaluate(cases, mock_judge))
    assert result["accuracy"] == 0.5
    assert result["macro_f1"] == pytest.approx((2 / 3 + 0 + 1) / 3)
    assert result["reviewed_cases"] == 1
    assert result["overstatements_predicted_as_supports"] == 1
    assert result["per_label"]["OVERSTATES"]["predictions"]["CANT_TELL"] == 1
    assert result["hard_negative_false_supports"] == {"count": 0, "total": 1, "rate": 0}
