"""Unit tests for backend/coach_local.py (runs fast without needing Ollama/GPU)."""

from __future__ import annotations

import json
from unittest.mock import patch

import pytest

from backend import coach_local


def test_coach_and_reword_flagged_parses_json_and_strips_markdown():
    fake_raw = (
        '```json\n'
        '{"explanation": "**Too strong:** The study only measured well-being, not clinical depression.", '
        '"reworded_sentence": "Kross et al. (2013) found that Facebook use predicted declines in subjective well-being."}\n'
        '```'
    )
    with patch.object(coach_local, "_generate_local", return_value=fake_raw):
        out = coach_local.coach_and_reword(
            sentence="Kross et al. (2013) proved Facebook causes depression.",
            citation_marker="Kross et al. (2013)",
            evidence=["Facebook use predicts declines in subjective well-being."],
            label="OVERSTATES",
        )
    assert out["explanation"].startswith("Too strong:")
    assert "**" not in out["explanation"]
    assert out["reworded_sentence"] is not None
    assert "Kross et al. (2013)" in out["reworded_sentence"]


def test_coach_and_reword_forces_null_reword_on_supports_and_cant_tell():
    fake_raw = json.dumps(
        {
            "explanation": "The abstract directly supports your sentence.",
            "reworded_sentence": "Should be discarded.",
        }
    )
    for label in ("SUPPORTS", "CANT_TELL"):
        with patch.object(coach_local, "_generate_local", return_value=fake_raw):
            out = coach_local.coach_and_reword(
                sentence="Exercise reduces stress (Tan, 2020).",
                citation_marker="(Tan, 2020)",
                evidence=["Regular exercise was linked to lower perceived stress."],
                label=label,
            )
        assert out["reworded_sentence"] is None


def test_coach_and_reword_retries_once_on_bad_json():
    responses = [
        "Not valid json at all",
        '{"explanation": "Paper found no significant link.", "reworded_sentence": "Lee (2021) found no significant link."}',
    ]
    with patch.object(coach_local, "_generate_local", side_effect=responses) as mock_gen:
        out = coach_local.coach_and_reword(
            sentence="Social media increases anxiety (Lee, 2021).",
            citation_marker="(Lee, 2021)",
            evidence=["No significant association was found."],
            label="CONTRADICTS",
        )
    assert mock_gen.call_count == 2
    assert out["reworded_sentence"] == "Lee (2021) found no significant link."


def test_answer_mascot_question_grounded_and_general():
    ctx = {
        "sentence": "Active learning improves mental health (Freeman et al., 2014).",
        "citation_marker": "(Freeman et al., 2014)",
        "verdict_label": "NOT_MENTIONED",
        "explanation": "The study examined exam scores and failure rates, not mental health.",
        "paper_title": "Active learning increases student performance in STEM",
        "paper_authors": ["S. Freeman"],
        "paper_year": 2014,
        "evidence_quotes": ["Students in traditional lectures were 1.5 times more likely to fail."],
    }
    with patch.object(
        coach_local,
        "_generate_local",
        return_value="The **abstract** focuses on exam scores and failure rates and does not mention mental health.",
    ):
        res_grounded = coach_local.answer_mascot_question(
            question="Did they measure mental health?",
            context=ctx,
            history=[{"role": "user", "content": "Hi"}, {"role": "assistant", "content": "Hello!"}],
            prefer_local=True,
        )
    assert res_grounded["model_used"] == "local_lora"
    assert res_grounded["grounded"] is True
    assert "**" not in res_grounded["answer"]

    with patch.object(
        coach_local,
        "_generate_local",
        return_value="APA 7th uses author-year citations like (Lee, 2021), while IEEE uses numbered brackets like [1].",
    ):
        res_general = coach_local.answer_mascot_question(
            question="APA vs IEEE?",
            context={},
            history=[],
            prefer_local=True,
        )
    assert res_general["grounded"] is False
    assert res_general["model_used"] == "local_lora"


def test_answer_mascot_question_respects_prefer_local_false():
    with pytest.raises(RuntimeError):
        coach_local.answer_mascot_question("Hi", {}, [], prefer_local=False)
