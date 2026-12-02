"""LLM-based citation claim judge and coaching rewriter.

Implements step 4 (option A) of the CiteCheck pipeline:
- `judge_llm(cited, evidence) -> Verdict`
- `judge_candidate(sentence, evidence) -> dict` (strict candidate check for Fix It)
"""

from __future__ import annotations

import json
import os
import re
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field, ValidationError

try:
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:
    pass

try:
    from backend.schemas import CitedSentence, EvidenceSet, Verdict
except ImportError:
    # Temporary fallback matching Section 5 of the team spec until
    # Helya merges `backend/schemas.py` into `main`.
    VerdictLabel = Literal[
        "SUPPORTS",
        "CONTRADICTS",
        "OVERSTATES",
        "NOT_MENTIONED",
        "CANT_TELL",
    ]

    class CitedSentence(BaseModel):
        sentence_id: str
        sentence: str
        citation_marker: str
        reference_raw: Optional[str] = None
        paragraph_index: int = 0

    class EvidenceItem(BaseModel):
        text: str
        score: float
        source: Literal["abstract", "full_text"] = "abstract"

    class EvidenceSet(BaseModel):
        sentence_id: str
        evidence: list[EvidenceItem] = Field(default_factory=list)

    class Verdict(BaseModel):
        sentence_id: str
        label: VerdictLabel
        confidence: float = Field(ge=0.0, le=1.0)
        evidence_quote: str
        explanation: str
        reworded_sentence: Optional[str] = None
        judge: Literal["llm", "nli"] = "llm"


class _LLMVerdictPayload(BaseModel):
    """Internal schema for validating raw JSON returned by the LLM."""

    label: Literal[
        "SUPPORTS",
        "CONTRADICTS",
        "OVERSTATES",
        "NOT_MENTIONED",
        "CANT_TELL",
    ]
    confidence: float = Field(ge=0.0, le=1.0)
    evidence_quote: str
    explanation: str
    reworded_sentence: Optional[str] = None


class _LLMCandidatePayload(BaseModel):
    """Internal schema for validating strict candidate-paper JSON output."""

    label: Literal[
        "SUPPORTS",
        "CONTRADICTS",
        "OVERSTATES",
        "NOT_MENTIONED",
        "CANT_TELL",
    ]
    confidence: float = Field(ge=0.0, le=1.0)


JUDGE_SYSTEM_PROMPT = """You are an academic citation verification assistant.
Your job is to judge whether retrieved evidence from a cited paper actually supports a student's cited sentence, and to coach the student with a concise explanation and an accurate rewrite when needed.

Label definitions (choose exactly one):
- SUPPORTS: The evidence clearly backs the claim made in the sentence.
- CONTRADICTS: The evidence says the opposite, or finds no significant effect where the sentence claims there is one.
- OVERSTATES: The evidence partly supports the claim, but the sentence is stronger than what the paper actually found (e.g., "proves" vs "suggests", claiming causation from correlation, or overgeneralizing from a small or specific sample).
- NOT_MENTIONED: The evidence does not address the claim at all.
- CANT_TELL: There is not enough information in the provided evidence to decide.

Output requirements:
- Return ONLY a single valid JSON object. Do not include markdown fences or extra commentary.
- Keys:
  - "label": one of "SUPPORTS", "CONTRADICTS", "OVERSTATES", "NOT_MENTIONED", "CANT_TELL"
  - "confidence": a float between 0.0 and 1.0
  - "evidence_quote": the most relevant verbatim quote from the provided evidence (or "" if none)
  - "explanation": 1-2 plain-English sentences explaining why this label was chosen
  - "reworded_sentence": for "CONTRADICTS", "OVERSTATES", and "NOT_MENTIONED", rewrite the student's sentence so it ONLY states what the evidence actually supports, keeping the original citation marker. Set to null when label is "SUPPORTS" or "CANT_TELL".
"""

CANDIDATE_SYSTEM_PROMPT = """You are a strict academic citation verifier for recommending replacement sources.
Decide whether the provided evidence from a candidate paper clearly and directly supports the student's sentence.

Rules:
- Be STRICT. Only output "SUPPORTS" when the evidence directly backs the core claim (including direction and strength of the claim).
- If the paper is merely on the same topic, only hints at the claim, or reports a weaker/correlational finding when the sentence claims causation, do NOT output "SUPPORTS" (use "NOT_MENTIONED" or "OVERSTATES").
- Return ONLY a valid JSON object with two keys:
  - "label": one of "SUPPORTS", "CONTRADICTS", "OVERSTATES", "NOT_MENTIONED", "CANT_TELL"
  - "confidence": a float between 0.0 and 1.0
"""


def _get_llm_client() -> tuple[Any, str]:
    """Create an OpenAI-compatible client from environment variables."""
    from openai import OpenAI

    api_key = os.getenv("LLM_API_KEY") or os.getenv("OPENAI_API_KEY")
    base_url = os.getenv("LLM_BASE_URL") or os.getenv("OPENAI_BASE_URL")
    model = os.getenv("LLM_MODEL", "gpt-4o-mini")

    if not api_key:
        raise RuntimeError(
            "Missing API key: set OPENAI_API_KEY (or LLM_API_KEY) in your .env file."
        )

    client_kwargs: dict[str, Any] = {"api_key": api_key}
    if base_url:
        client_kwargs["base_url"] = base_url

    return OpenAI(**client_kwargs), model


def _format_evidence(evidence_items: list[Any]) -> str:
    """Format evidence items into a numbered list for the prompt."""
    lines: list[str] = []
    for idx, item in enumerate(evidence_items, start=1):
        if isinstance(item, dict):
            text = item.get("text", "")
            source = item.get("source", "abstract")
            score = item.get("score", 0.0)
        else:
            text = getattr(item, "text", "")
            source = getattr(item, "source", "abstract")
            score = getattr(item, "score", 0.0)
        lines.append(f"[{idx}] ({source}, score={score:.2f}) {text}")
    return "\n".join(lines)


def _strip_json_fences(raw_text: str) -> str:
    """Remove optional markdown code fences around JSON output."""
    cleaned = raw_text.strip()
    fence_match = re.match(r"^```(?:json)?\s*(.*?)\s*```$", cleaned, flags=re.DOTALL)
    if fence_match:
        return fence_match.group(1).strip()
    return cleaned


def _call_json_with_retry(
    system_prompt: str,
    user_prompt: str,
    schema_cls: type[BaseModel],
    temperature: float = 0.1,
) -> BaseModel:
    """Call the LLM and validate JSON output against `schema_cls`, retrying once if invalid."""
    client, model = _get_llm_client()
    messages: list[dict[str, str]] = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_prompt},
    ]

    last_error: Optional[Exception] = None
    for attempt in range(2):
        response = client.chat.completions.create(
            model=model,
            messages=messages,
            temperature=temperature,
        )
        raw_content = response.choices[0].message.content or ""
        cleaned = _strip_json_fences(raw_content)

        try:
            data = json.loads(cleaned)
            return schema_cls.model_validate(data)
        except (json.JSONDecodeError, ValidationError) as exc:
            last_error = exc
            if attempt == 0:
                messages.append({"role": "assistant", "content": raw_content})
                messages.append(
                    {
                        "role": "user",
                        "content": (
                            f"Your previous output was invalid ({exc}). "
                            "Return ONLY a valid JSON object matching the required schema."
                        ),
                    }
                )

    raise ValueError(f"LLM failed to return valid JSON after 2 attempts: {last_error}")


def judge_llm(cited: CitedSentence, evidence: EvidenceSet) -> Verdict:
    """Judge whether retrieved evidence supports a cited sentence using an LLM."""
    if not evidence.evidence:
        return Verdict(
            sentence_id=cited.sentence_id,
            label="CANT_TELL",
            confidence=0.0,
            evidence_quote="",
            explanation="No evidence sentences were retrieved from the cited paper.",
            reworded_sentence=None,
            judge="llm",
        )

    evidence_block = _format_evidence(evidence.evidence)
    user_prompt = (
        f"Student sentence: {cited.sentence}\n"
        f"Citation marker: {cited.citation_marker}\n\n"
        f"Retrieved evidence from the cited paper:\n{evidence_block}\n\n"
        "Return the JSON verdict."
    )

    parsed = _call_json_with_retry(
        system_prompt=JUDGE_SYSTEM_PROMPT,
        user_prompt=user_prompt,
        schema_cls=_LLMVerdictPayload,
        temperature=0.1,
    )
    assert isinstance(parsed, _LLMVerdictPayload)

    reworded = (
        None
        if parsed.label in ("SUPPORTS", "CANT_TELL")
        else parsed.reworded_sentence
    )

    return Verdict(
        sentence_id=cited.sentence_id,
        label=parsed.label,
        confidence=parsed.confidence,
        evidence_quote=parsed.evidence_quote,
        explanation=parsed.explanation,
        reworded_sentence=reworded,
        judge="llm",
    )


def judge_candidate(sentence: str, evidence: list[dict[str, Any]]) -> dict[str, Any]:
    """Strictly judge whether a candidate paper's evidence supports `sentence`.

    Used by `backend/fix.py` to filter alternative papers before recommending them.
    Returns `{"label": ..., "confidence": ...}`.
    """
    if not evidence:
        return {"label": "CANT_TELL", "confidence": 0.0}

    evidence_block = _format_evidence(evidence)
    user_prompt = (
        f"Student sentence: {sentence}\n\n"
        f"Candidate paper evidence:\n{evidence_block}\n\n"
        "Return the JSON verdict."
    )

    parsed = _call_json_with_retry(
        system_prompt=CANDIDATE_SYSTEM_PROMPT,
        user_prompt=user_prompt,
        schema_cls=_LLMCandidatePayload,
        temperature=0.0,
    )
    assert isinstance(parsed, _LLMCandidatePayload)

    return {
        "label": parsed.label,
        "confidence": parsed.confidence,
    }
