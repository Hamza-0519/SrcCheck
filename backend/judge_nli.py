"""Fine-tuned NLI citation claim judge and candidate verifier (Phase 2: 4-class + Private Coach).

Implements step 4 (option B) of the CiteCheck pipeline:
- `judge_nli(cited, evidence) -> Verdict`
- `judge_candidate(sentence, evidence) -> dict` (local NLI check for Fix It)

Supports both Phase 2 4-class models (`SUPPORTS`, `CONTRADICTS`, `OVERSTATES`, `NOT_MENTIONED`)
and Phase 1 3-class models (`SUPPORTS`, `CONTRADICTS`, `NOT_MENTIONED`).
When `USE_LOCAL_COACH=1` (default), coaching explanations and rewords are generated locally via
`backend.coach_local.coach_and_reword` so Private Mode makes zero commercial API calls.
"""

from __future__ import annotations

import os
import re
import threading
from functools import lru_cache
from pathlib import Path
from typing import Any, Optional

import torch
from pydantic import BaseModel
from transformers import AutoModelForSequenceClassification, AutoTokenizer

try:
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:
    pass

try:
    from backend.extract import strip_citations
except ImportError:
    def strip_citations(sentence: str) -> str:
        """Fallback citation stripper if backend.extract dependencies are absent."""
        cleaned = re.sub(
            r"\s*\([^)]*\d{4}[^)]*\)|\s*\[\d+(?:\s*[-–,]\s*\d+)*\]",
            "",
            sentence,
        )
        return re.sub(r"\s+([.,;])", r"\1", cleaned).strip()

from backend.judge_llm import _call_json_with_retry, _format_evidence
from backend.schemas import CitedSentence, EvidenceSet, Label, Verdict

_MODELS_DIR = Path(__file__).resolve().parent.parent / "ml" / "models"
DEFAULT_DEBERTA_LARGE_DIR = _MODELS_DIR / "deberta-v3-large-citecheck-4class"
DEFAULT_DEBERTA_BASE_DIR = _MODELS_DIR / "deberta-v3-base-citecheck-4class"
DEFAULT_LOCAL_MODEL_DIR = _MODELS_DIR / "minilm-scifact-nli"
LOCAL_MODEL_CANDIDATES = (
    DEFAULT_DEBERTA_LARGE_DIR,
    DEFAULT_DEBERTA_BASE_DIR,
    DEFAULT_LOCAL_MODEL_DIR,
)
FALLBACK_HF_MODEL = "cross-encoder/nli-MiniLM2-L6-H768"
MIN_EVIDENCE_CHARS = 40
MAX_LENGTH = 384
NLI_DECISION_THRESHOLD = float(os.getenv("NLI_DECISION_THRESHOLD", "0.55"))

_INFER_LOCK = threading.Lock()
_CANONICAL_LABEL_MAP = {
    "entailment": "SUPPORTS",
    "supports": "SUPPORTS",
    "support": "SUPPORTS",
    "contradiction": "CONTRADICTS",
    "contradicts": "CONTRADICTS",
    "contradict": "CONTRADICTS",
    "overstates": "OVERSTATES",
    "overstate": "OVERSTATES",
    "neutral": "NOT_MENTIONED",
    "not_mentioned": "NOT_MENTIONED",
}

COACHING_SYSTEM_PROMPT = """You are an academic citation coaching assistant.
An NLI classifier has already assigned a verdict label for a student's cited sentence based on retrieved paper evidence.

Given the student's sentence, the citation marker, the retrieved evidence, and the assigned label, return ONLY a single valid JSON object (no markdown fences) with:
- "explanation": 1-2 plain-English sentences explaining why the evidence leads to this verdict.
- "reworded_sentence": if label is "CONTRADICTS", "OVERSTATES", or "NOT_MENTIONED", rewrite the student's sentence so it accurately states only what the evidence supports (keeping the original citation marker). Set to null if label is "SUPPORTS" or "CANT_TELL".
"""


class _CoachingPayload(BaseModel):
    """Internal schema for validating LLM coaching output."""

    explanation: str
    reworded_sentence: Optional[str] = None


def _resolve_model_source() -> str:
    """Resolve NLI model source: NLI_MODEL_ID -> NLI_MODEL_PATH -> local models -> HF fallback."""
    env_model_id = os.getenv("NLI_MODEL_ID", "").strip()
    if env_model_id:
        return env_model_id

    env_path = os.getenv("NLI_MODEL_PATH", "").strip()
    if env_path:
        return env_path

    for local_dir in LOCAL_MODEL_CANDIDATES:
        if (local_dir / "config.json").exists():
            return str(local_dir)

    print(
        f"[judge_nli] No local fine-tuned model found in {_MODELS_DIR}; "
        f"falling back to {FALLBACK_HF_MODEL}"
    )
    return FALLBACK_HF_MODEL


@lru_cache(maxsize=1)
def _load_nli_model() -> tuple[Any, Any, str, dict[str, int]]:
    """Load tokenizer, model, device, and canonical label-to-index map once (thread-safe)."""
    model_source = _resolve_model_source()
    tokenizer = AutoTokenizer.from_pretrained(model_source)
    model = AutoModelForSequenceClassification.from_pretrained(model_source)

    device = (
        "cuda"
        if torch.cuda.is_available()
        else "mps"
        if torch.backends.mps.is_available()
        else "cpu"
    )
    model.to(device)
    model.eval()

    label_to_idx: dict[str, int] = {}
    for raw_idx, raw_name in model.config.id2label.items():
        canonical = _CANONICAL_LABEL_MAP.get(str(raw_name).strip().lower())
        if canonical:
            label_to_idx[canonical] = int(raw_idx)

    required = {"SUPPORTS", "CONTRADICTS", "NOT_MENTIONED"}
    if not required.issubset(label_to_idx.keys()):
        raise RuntimeError(
            f"Unexpected id2label mapping in {model_source}: {model.config.id2label}"
        )

    return tokenizer, model, device, label_to_idx


def _clean_claim(sentence: str, citation_marker: str = "") -> str:
    """Strip citation markers so the NLI hypothesis matches un-cited claim phrasing."""
    cleaned = strip_citations(sentence)
    if citation_marker and citation_marker in cleaned:
        cleaned = cleaned.replace(citation_marker, "")
    cleaned = re.sub(r"\s+([.,;])", r"\1", re.sub(r"\s{2,}", " ", cleaned)).strip()
    return cleaned or sentence.strip()


def _score_evidence(
    claim: str, evidence_texts: list[str]
) -> tuple[Label, float, Optional[str]]:
    """Score claim against individual evidence sentences and their combined context.

    Supports both 4-class models (with native `OVERSTATES`) and 3-class models.
    When `OVERSTATES` is supported and the combined multi-sentence context flags an
    overstatement, `OVERSTATES` takes precedence over a single-sentence `SUPPORTS`
    so caveats in neighboring sentences are respected and Fix-it never accepts an
    overstated candidate as `SUPPORTS`.
    """
    claim = _clean_claim(claim)
    cleaned = [t.strip() for t in evidence_texts if t and t.strip()]
    if not cleaned or sum(len(t) for t in cleaned) < MIN_EVIDENCE_CHARS:
        return ("CANT_TELL", 0.0, cleaned[0] if cleaned else None)

    candidates = list(cleaned)
    if len(cleaned) > 1:
        candidates.append(" ".join(cleaned))

    tokenizer, model, device, label_to_idx = _load_nli_model()

    with _INFER_LOCK:
        encoded = tokenizer(
            candidates,
            [claim] * len(candidates),
            padding=True,
            truncation=True,
            max_length=MAX_LENGTH,
            return_tensors="pt",
        )
        encoded = {k: v.to(device) for k, v in encoded.items()}
        with torch.no_grad():
            logits = model(**encoded).logits
            probs = torch.softmax(logits, dim=-1).detach().cpu()

    sup_idx = label_to_idx["SUPPORTS"]
    con_idx = label_to_idx["CONTRADICTS"]
    neu_idx = label_to_idx["NOT_MENTIONED"]
    ovr_idx = label_to_idx.get("OVERSTATES")

    sup_scores = probs[:, sup_idx].tolist()
    con_scores = probs[:, con_idx].tolist()
    neu_scores = probs[:, neu_idx].tolist()
    ovr_scores = probs[:, ovr_idx].tolist() if ovr_idx is not None else None

    best_sup = max(sup_scores)
    best_con = max(con_scores)
    best_ovr = max(ovr_scores) if ovr_scores is not None else -1.0

    n_sents = len(cleaned)
    combined_idx = len(candidates) - 1

    # Multi-sentence caveat guard: if the full combined context predicts OVERSTATES
    # above threshold (and stronger than SUPPORTS/CONTRADICTS on combined), keep OVERSTATES
    # instead of letting one isolated partial sentence flip the verdict to SUPPORTS.
    if (
        ovr_scores is not None
        and n_sents > 1
        and ovr_scores[combined_idx] >= NLI_DECISION_THRESHOLD
        and ovr_scores[combined_idx] >= sup_scores[combined_idx]
        and ovr_scores[combined_idx] >= con_scores[combined_idx]
        and best_con <= ovr_scores[combined_idx]
    ):
        best_sent_idx = max(range(n_sents), key=lambda i: ovr_scores[i])
        return (
            "OVERSTATES",
            float(max(best_ovr, ovr_scores[combined_idx])),
            cleaned[best_sent_idx],
        )

    # Pick the highest-scoring non-neutral class above threshold (conservative tie-break:
    # CONTRADICTS > OVERSTATES > SUPPORTS so borderline cases are never over-accepted).
    if max(best_sup, best_con, best_ovr) >= NLI_DECISION_THRESHOLD:
        if best_con >= best_sup and best_con >= best_ovr:
            best_sent_idx = max(range(n_sents), key=lambda i: con_scores[i])
            return ("CONTRADICTS", float(best_con), cleaned[best_sent_idx])
        if ovr_scores is not None and best_ovr >= best_sup:
            best_sent_idx = max(range(n_sents), key=lambda i: ovr_scores[i])
            return ("OVERSTATES", float(best_ovr), cleaned[best_sent_idx])
        best_sent_idx = max(range(n_sents), key=lambda i: sup_scores[i])
        return ("SUPPORTS", float(best_sup), cleaned[best_sent_idx])

    # Combined candidate (last index when len(cleaned) > 1) best captures overall neutrality.
    return ("NOT_MENTIONED", float(neu_scores[combined_idx]), cleaned[0])


def _default_explanation(label: Label, confidence: float, quote: Optional[str]) -> str:
    """Fallback explanation when running offline without local or cloud coaching."""
    if label == "CANT_TELL":
        return "There is not enough evidence text from the cited paper to verify this claim."
    if label == "SUPPORTS":
        return (
            f"The local NLI model indicates the retrieved evidence supports this claim "
            f"(confidence {confidence:.2f})."
        )
    if label == "CONTRADICTS":
        return (
            f"The local NLI model indicates the retrieved evidence contradicts this claim "
            f"(confidence {confidence:.2f})."
        )
    if label == "OVERSTATES":
        return (
            f"The local NLI model indicates your sentence overstates what the retrieved "
            f"evidence actually shows (confidence {confidence:.2f})."
        )
    return (
        f"The local NLI model found no clear evidence supporting or contradicting this claim "
        f"(confidence {confidence:.2f})."
    )


def _use_local_coach() -> bool:
    """Return True unless USE_LOCAL_COACH is explicitly disabled."""
    return os.getenv("USE_LOCAL_COACH", "1").strip().lower() not in (
        "0",
        "false",
        "no",
        "off",
    )


def _coach_with_local(
    cited: CitedSentence,
    evidence: EvidenceSet,
    label: Label,
) -> Optional[tuple[str, Optional[str]]]:
    """Generate coaching explanation & reword 100% locally via backend.coach_local."""
    if not _use_local_coach():
        return None
    try:
        from backend.coach_local import coach_and_reword
    except ImportError:
        return None

    try:
        out = coach_and_reword(
            sentence=cited.sentence,
            citation_marker=cited.citation_marker,
            evidence=[item.text for item in evidence.evidence],
            label=label,
        )
        explanation = str(out.get("explanation") or "").strip()
        if not explanation:
            return None
        reworded = (
            None
            if label in ("SUPPORTS", "CANT_TELL")
            else (str(out["reworded_sentence"]).strip() if out.get("reworded_sentence") else None)
        )
        return (explanation, reworded)
    except Exception as exc:
        print(f"[judge_nli] Local coach unavailable ({exc}); checking fallback")
        return None


def _coach_with_llm(
    cited: CitedSentence,
    evidence: EvidenceSet,
    label: Label,
    confidence: float,
    quote: Optional[str],
) -> tuple[str, Optional[str]]:
    """Generate explanation and optional rewrite using the LLM, with offline fallback."""
    if label == "CANT_TELL":
        return (_default_explanation(label, confidence, quote), None)

    use_coaching = os.getenv("NLI_USE_LLM_COACHING", "1") != "0"
    has_key = bool(os.getenv("LLM_API_KEY") or os.getenv("OPENAI_API_KEY"))
    if not use_coaching or not has_key:
        return (_default_explanation(label, confidence, quote), None)

    evidence_block = _format_evidence(evidence.evidence)
    user_prompt = (
        f"Assigned NLI label: {label} (confidence={confidence:.2f})\n"
        f"Student sentence: {cited.sentence}\n"
        f"Citation marker: {cited.citation_marker}\n"
        f"Most relevant quote: {quote or ''}\n\n"
        f"Retrieved evidence from the cited paper:\n{evidence_block}\n\n"
        "Return the JSON coaching response."
    )

    try:
        parsed = _call_json_with_retry(
            system_prompt=COACHING_SYSTEM_PROMPT,
            user_prompt=user_prompt,
            schema_cls=_CoachingPayload,
            temperature=0.1,
        )
        assert isinstance(parsed, _CoachingPayload)
        reworded = (
            None if label in ("SUPPORTS", "CANT_TELL") else parsed.reworded_sentence
        )
        return (parsed.explanation, reworded)
    except Exception as exc:
        print(f"[judge_nli] LLM coaching fallback ({exc})")
        return (_default_explanation(label, confidence, quote), None)


def _generate_coaching(
    cited: CitedSentence,
    evidence: EvidenceSet,
    label: Label,
    confidence: float,
    quote: Optional[str],
) -> tuple[str, Optional[str]]:
    """Try 100% local fine-tuned coach first, then LLM fallback, then offline template."""
    if label == "CANT_TELL":
        return (_default_explanation(label, confidence, quote), None)

    local_result = _coach_with_local(cited, evidence, label)
    if local_result is not None:
        return local_result

    return _coach_with_llm(cited, evidence, label, confidence, quote)


def judge_nli(cited: CitedSentence, evidence: EvidenceSet) -> Verdict:
    """Judge whether retrieved evidence supports a cited sentence using our fine-tuned NLI model."""
    texts = [item.text for item in evidence.evidence]
    claim = _clean_claim(cited.sentence, cited.citation_marker)
    label, confidence, quote = _score_evidence(claim, texts)
    explanation, reworded = _generate_coaching(cited, evidence, label, confidence, quote)

    return Verdict(
        sentence_id=cited.sentence_id,
        label=label,
        confidence=round(confidence, 4),
        evidence_quote=quote,
        explanation=explanation,
        reworded_sentence=reworded,
        judge="nli",
    )


def judge_candidate(sentence: str, evidence: list[dict[str, Any]]) -> dict[str, Any]:
    """Judge whether a candidate paper's evidence supports `sentence` using local NLI only.

    Used by `backend/fix.py` when `judge="nli"` is selected.
    Returns `{"label": ..., "confidence": ...}`.
    """
    texts = [str(item.get("text", "")).strip() for item in evidence if item.get("text")]
    label, confidence, _ = _score_evidence(sentence, texts)
    return {
        "label": label,
        "confidence": round(confidence, 4),
    }
