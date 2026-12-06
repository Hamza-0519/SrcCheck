"""Unit tests for backend/judge_nli.py (Phase 2: 4-class OVERSTATES + Private Coach).

Runs completely offline and fast using mocked tokenizer/model logits and mocked coaching.
"""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import patch

import pytest
import torch

from backend import coach_local, judge_nli
from backend.schemas import CitedSentence, Evidence, EvidenceSet


class _FakeTokenizer:
    """Minimal mock tokenizer capturing max_length and batch size."""

    def __init__(self) -> None:
        self.last_max_length: int | None = None
        self.last_candidates: list[str] = []

    def __call__(
        self,
        candidates: list[str],
        claims: list[str],
        *,
        padding: bool = True,
        truncation: bool = True,
        max_length: int = 384,
        return_tensors: str = "pt",
    ) -> dict[str, torch.Tensor]:
        self.last_max_length = max_length
        self.last_candidates = list(candidates)
        n = len(candidates)
        return {
            "input_ids": torch.ones((n, 4), dtype=torch.long),
            "attention_mask": torch.ones((n, 4), dtype=torch.long),
        }


class _FakeNLIModel:
    """Minimal mock NLI sequence classifier returning predetermined logits."""

    def __init__(self, logits: list[list[float]], id2label: dict[int, str]) -> None:
        self._logits = torch.tensor(logits, dtype=torch.float32)
        self.config = SimpleNamespace(id2label=id2label)

    def __call__(self, **kwargs) -> SimpleNamespace:
        return SimpleNamespace(logits=self._logits)


LABEL_TO_IDX_4C = {
    "SUPPORTS": 0,
    "CONTRADICTS": 1,
    "OVERSTATES": 2,
    "NOT_MENTIONED": 3,
}
ID2LABEL_4C = {v: k for k, v in LABEL_TO_IDX_4C.items()}

LABEL_TO_IDX_3C = {
    "SUPPORTS": 0,
    "CONTRADICTS": 1,
    "NOT_MENTIONED": 2,
}
ID2LABEL_3C = {0: "entailment", 1: "contradiction", 2: "neutral"}


def _make_cited(
    sentence: str = "Kross et al. (2013) proved Facebook use causes clinical depression in all young adults.",
    marker: str = "Kross et al. (2013)",
) -> CitedSentence:
    return CitedSentence(
        sentence_id="s1",
        sentence=sentence,
        citation_marker=marker,
        reference_raw="Kross, E. et al. (2013). Facebook use predicts declines in subjective well-being.",
        paragraph_index=0,
    )


def _make_evidence(texts: list[str]) -> EvidenceSet:
    return EvidenceSet(
        sentence_id="s1",
        evidence=[Evidence(text=t, score=0.85, source="abstract") for t in texts],
    )


# --------------------------------------------------------------------------- #
# 1. Model Source Resolution & MAX_LENGTH
# --------------------------------------------------------------------------- #
def test_max_length_is_384():
    assert judge_nli.MAX_LENGTH == 384


def test_resolve_model_source_priority(tmp_path, monkeypatch):
    large_dir = tmp_path / "deberta-v3-large-citecheck-4class"
    base_dir = tmp_path / "deberta-v3-base-citecheck-4class"
    minilm_dir = tmp_path / "minilm-scifact-nli"
    for d in (large_dir, base_dir, minilm_dir):
        d.mkdir()
        (d / "config.json").write_text("{}", encoding="utf-8")

    monkeypatch.setattr(
        judge_nli,
        "LOCAL_MODEL_CANDIDATES",
        (large_dir, base_dir, minilm_dir),
    )

    # 1. NLI_MODEL_ID takes highest precedence
    monkeypatch.setenv("NLI_MODEL_ID", "yanfei/citecheck-deberta-v3-large-4class")
    monkeypatch.setenv("NLI_MODEL_PATH", "/some/other/path")
    assert judge_nli._resolve_model_source() == "yanfei/citecheck-deberta-v3-large-4class"

    # 2. NLI_MODEL_PATH is second when NLI_MODEL_ID is empty
    monkeypatch.setenv("NLI_MODEL_ID", "   ")
    assert judge_nli._resolve_model_source() == "/some/other/path"

    # 3. Local models in priority order (DeBERTa-large -> DeBERTa-base -> MiniLM)
    monkeypatch.delenv("NLI_MODEL_ID", raising=False)
    monkeypatch.delenv("NLI_MODEL_PATH", raising=False)
    assert judge_nli._resolve_model_source() == str(large_dir)

    (large_dir / "config.json").unlink()
    assert judge_nli._resolve_model_source() == str(base_dir)

    (base_dir / "config.json").unlink()
    assert judge_nli._resolve_model_source() == str(minilm_dir)

    # 4. HF fallback when no env or local checkpoints exist
    (minilm_dir / "config.json").unlink()
    assert judge_nli._resolve_model_source() == judge_nli.FALLBACK_HF_MODEL


# --------------------------------------------------------------------------- #
# 2. Native 4-Class Scoring (SUPPORTS / CONTRADICTS / OVERSTATES / NOT_MENTIONED / CANT_TELL)
# --------------------------------------------------------------------------- #
@pytest.mark.parametrize(
    ("logits", "expected_label"),
    [
        ([[4.0, -2.0, -1.0, -2.0]], "SUPPORTS"),
        ([[-2.0, 4.0, -1.0, -2.0]], "CONTRADICTS"),
        ([[-1.0, -2.0, 4.0, -2.0]], "OVERSTATES"),
        ([[-1.0, -1.0, -1.0, 4.0]], "NOT_MENTIONED"),
    ],
)
def test_score_evidence_4class_single_sentence(logits, expected_label):
    tok = _FakeTokenizer()
    model = _FakeNLIModel(logits, ID2LABEL_4C)
    with patch.object(
        judge_nli,
        "_load_nli_model",
        return_value=(tok, model, "cpu", LABEL_TO_IDX_4C),
    ):
        label, conf, quote = judge_nli._score_evidence(
            "Facebook use predicts declines in subjective well-being.",
            [
                "Facebook use predicts declines in the two components of subjective well-being in young adults."
            ],
        )

    assert label == expected_label
    assert conf > 0.8
    assert quote is not None
    assert tok.last_max_length == 384


def test_score_evidence_returns_cant_tell_on_short_or_empty_evidence():
    label, conf, quote = judge_nli._score_evidence("Some claim.", [])
    assert (label, conf, quote) == ("CANT_TELL", 0.0, None)

    label2, conf2, quote2 = judge_nli._score_evidence("Some claim.", ["Too short."])
    assert label2 == "CANT_TELL"
    assert conf2 == 0.0
    assert quote2 == "Too short."


def test_score_evidence_combined_overstates_beats_single_sentence_supports():
    """Caveat in sentence 2 makes combined context OVERSTATES -> never accepted as SUPPORTS."""
    tok = _FakeTokenizer()
    # Row 0 (sent 1): slight SUPPORTS (prob ~0.78)
    # Row 1 (sent 2): neutral caveat
    # Row 2 (combined): strong OVERSTATES (prob ~0.92)
    logits = [
        [2.0, -1.0, 0.5, -1.0],
        [-1.0, -1.0, 0.2, 2.5],
        [-1.0, -2.0, 3.5, -1.0],
    ]
    model = _FakeNLIModel(logits, ID2LABEL_4C)
    ev = [
        "Brief mindfulness sessions were linked to modest reductions in self-reported test stress.",
        "This was a small uncontrolled pilot of 48 undergraduates; larger trials are needed.",
    ]

    with patch.object(
        judge_nli,
        "_load_nli_model",
        return_value=(tok, model, "cpu", LABEL_TO_IDX_4C),
    ):
        label, conf, quote = judge_nli._score_evidence(
            "Daily mindfulness proves exam anxiety is completely eliminated.", ev
        )
        cand = judge_nli.judge_candidate(
            "Daily mindfulness proves exam anxiety is completely eliminated.",
            [{"text": t} for t in ev],
        )

    assert label == "OVERSTATES"
    assert conf > 0.85
    assert quote in ev
    assert cand["label"] == "OVERSTATES"
    assert cand["label"] != "SUPPORTS"


def test_score_evidence_backward_compatible_with_3class_minilm():
    tok = _FakeTokenizer()
    model = _FakeNLIModel([[4.0, -2.0, -2.0]], ID2LABEL_3C)
    with patch.object(
        judge_nli,
        "_load_nli_model",
        return_value=(tok, model, "cpu", LABEL_TO_IDX_3C),
    ):
        label, conf, quote = judge_nli._score_evidence(
            "Active learning lowers failure rates.",
            ["Students in traditional lectures were 1.5 times more likely to fail than active learning students."],
        )

    assert label == "SUPPORTS"
    assert conf > 0.9
    assert quote is not None


# --------------------------------------------------------------------------- #
# 3. 100% Private Mode Coaching Wiring & Fallback Chain
# --------------------------------------------------------------------------- #
def test_judge_nli_uses_local_coach_with_zero_external_api_calls(monkeypatch):
    monkeypatch.setenv("USE_LOCAL_COACH", "1")
    monkeypatch.setenv("LLM_API_KEY", "fake-key-should-not-be-called")

    cited = _make_cited()
    ev = _make_evidence(
        ["Facebook use predicts declines in subjective well-being in young adults."]
    )

    local_payload = {
        "explanation": "Your sentence claims Facebook causes clinical depression in all young adults, whereas Kross et al. (2013) only found declines in subjective well-being.",
        "reworded_sentence": "Kross et al. (2013) found that Facebook use predicts declines in subjective well-being among young adults.",
    }

    with (
        patch.object(
            judge_nli,
            "_score_evidence",
            return_value=("OVERSTATES", 0.91, ev.evidence[0].text),
        ),
        patch.object(
            coach_local, "coach_and_reword", return_value=local_payload
        ) as mock_local,
        patch.object(
            judge_nli,
            "_call_json_with_retry",
            side_effect=AssertionError("External LLM must not be called when local coach succeeds"),
        ) as mock_llm,
    ):
        verdict = judge_nli.judge_nli(cited, ev)

    assert mock_local.call_count == 1
    assert mock_llm.call_count == 0
    assert verdict.label == "OVERSTATES"
    assert verdict.judge == "nli"
    assert verdict.reworded_sentence == local_payload["reworded_sentence"]
    assert "subjective well-being" in verdict.explanation


def test_judge_nli_forces_null_reword_on_supports(monkeypatch):
    monkeypatch.setenv("USE_LOCAL_COACH", "1")
    cited = _make_cited("Exercise is linked to lower stress (Tan, 2020).", "(Tan, 2020)")
    ev = _make_evidence(["Higher physical activity was associated with lower perceived stress."])

    with (
        patch.object(
            judge_nli,
            "_score_evidence",
            return_value=("SUPPORTS", 0.94, ev.evidence[0].text),
        ),
        patch.object(
            coach_local,
            "coach_and_reword",
            return_value={
                "explanation": "The study directly supports this association.",
                "reworded_sentence": "Should be ignored on SUPPORTS.",
            },
        ),
    ):
        verdict = judge_nli.judge_nli(cited, ev)

    assert verdict.label == "SUPPORTS"
    assert verdict.reworded_sentence is None


def test_judge_nli_falls_back_from_local_to_llm_and_requests_overstates_reword(monkeypatch):
    monkeypatch.setenv("USE_LOCAL_COACH", "1")
    monkeypatch.setenv("NLI_USE_LLM_COACHING", "1")
    monkeypatch.setenv("LLM_API_KEY", "test-key")

    assert '"OVERSTATES"' in judge_nli.COACHING_SYSTEM_PROMPT

    cited = _make_cited()
    ev = _make_evidence(
        ["Facebook use predicts declines in subjective well-being in young adults."]
    )

    llm_payload = judge_nli._CoachingPayload(
        explanation="The paper tracked well-being declines, not clinical depression.",
        reworded_sentence="Kross et al. (2013) reported declines in subjective well-being linked to Facebook use.",
    )

    with (
        patch.object(
            judge_nli,
            "_score_evidence",
            return_value=("OVERSTATES", 0.87, ev.evidence[0].text),
        ),
        patch.object(
            coach_local,
            "coach_and_reword",
            side_effect=RuntimeError("Ollama not running"),
        ),
        patch.object(
            judge_nli, "_call_json_with_retry", return_value=llm_payload
        ) as mock_llm,
    ):
        verdict = judge_nli.judge_nli(cited, ev)

    assert mock_llm.call_count == 1
    assert verdict.label == "OVERSTATES"
    assert verdict.explanation == llm_payload.explanation
    assert verdict.reworded_sentence == llm_payload.reworded_sentence


def test_judge_nli_offline_template_fallback_for_overstates(monkeypatch):
    monkeypatch.setenv("USE_LOCAL_COACH", "0")
    monkeypatch.setenv("NLI_USE_LLM_COACHING", "0")

    cited = _make_cited()
    ev = _make_evidence(
        ["Facebook use predicts declines in subjective well-being in young adults."]
    )

    with (
        patch.object(
            judge_nli,
            "_score_evidence",
            return_value=("OVERSTATES", 0.88, ev.evidence[0].text),
        ),
        patch.object(
            judge_nli,
            "_call_json_with_retry",
            side_effect=AssertionError("LLM must not be called when NLI_USE_LLM_COACHING=0"),
        ),
    ):
        verdict = judge_nli.judge_nli(cited, ev)

    assert verdict.label == "OVERSTATES"
    assert "overstates" in verdict.explanation.lower()
    assert verdict.reworded_sentence is None
