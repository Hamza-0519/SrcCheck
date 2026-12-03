"""Connects steps 1→5. Owner: Helya.

    run_check(text, judge="llm", find_fixes=True) -> dict   (Section 5.6 response)
    run_fix(cited, verdict) -> dict                         (one FixSuggestion, for POST /fix)

Yanfei's judge functions are imported if they exist; otherwise safe stubs are used
(stubs return CANT_TELL and never say SUPPORTS, so no fake fixes are suggested).
"""
from __future__ import annotations

import functools
import hashlib
import json
import os
import random
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Callable, Optional

from backend.extract import extract_cited_sentences
from backend.fix import find_fixes as _find_fixes
from backend.http_cache import cache_get, cache_set
from backend.lookup import lookup_paper
from backend.retrieve import retrieve_evidence
from backend.schemas import (
    FLAG_LABELS,
    LABELS,
    CheckResponse,
    CheckResult,
    CitedSentence,
    Evidence,
    EvidenceSet,
    FixSuggestion,
    PaperMatch,
    Verdict,
)

MAX_WORKERS = 6

# The free Gemini tier allows only a few requests per minute. The fix step fires many judge calls
# in parallel, so without this every call past the limit failed with 429 and its candidate was
# silently dropped. LLM judge calls share a small number of slots and back off on 429.
LLM_MAX_CONCURRENT = int(os.getenv("LLM_MAX_CONCURRENT", "2"))
# Calls per minute we allow ourselves (Gemini free tier ~15). Pacing avoids most 429s up front;
# set LLM_RPM=0 with a paid key to turn pacing off.
LLM_RPM = float(os.getenv("LLM_RPM", "15"))
LLM_RATE_LIMIT_RETRIES = 6
_llm_slots = threading.BoundedSemaphore(LLM_MAX_CONCURRENT)
_pace_lock = threading.Lock()
_next_call_at = 0.0


def _wait_for_turn() -> None:
    """Space LLM call starts at least 60/LLM_RPM seconds apart (across all threads)."""
    global _next_call_at
    if LLM_RPM <= 0:
        return
    with _pace_lock:
        now = time.monotonic()
        start = max(now, _next_call_at)
        _next_call_at = start + 60.0 / LLM_RPM
    if start > now:
        time.sleep(start - now)


def _is_rate_limit(e: Exception) -> bool:
    text = str(e).lower()
    return getattr(e, "status_code", None) == 429 or "429" in text or "resource_exhausted" in text


# Circuit breaker: if a call still gets 429s after every retry, the quota (often the free tier's
# daily limit) is gone; stop calling the LLM for a while so a check fails fast (CANT_TELL /
# no fix) instead of every queued call spending minutes in backoff.
LLM_QUOTA_COOLDOWN = float(os.getenv("LLM_QUOTA_COOLDOWN", "600"))
_quota_out_until = 0.0


class LLMQuotaExhausted(RuntimeError):
    pass


def llm_quota_exhausted() -> bool:
    return time.monotonic() < _quota_out_until


def _trip_breaker() -> None:
    global _quota_out_until
    _quota_out_until = time.monotonic() + LLM_QUOTA_COOLDOWN
    print(f"[pipeline] LLM still rate-limited after {LLM_RATE_LIMIT_RETRIES} retries: "
          f"pausing LLM calls for {LLM_QUOTA_COOLDOWN:.0f}s (quota probably used up)")


def rate_limited(fn: Callable) -> Callable:
    """Wrap an LLM judge: paced to LLM_RPM, at most LLM_MAX_CONCURRENT at once; on 429 back off
    (4s, 8s, 16s, 30s, 60s, 60s) and retry; if it's still 429, trip the circuit breaker."""
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        for attempt in range(LLM_RATE_LIMIT_RETRIES + 1):
            if llm_quota_exhausted():
                raise LLMQuotaExhausted("LLM quota exhausted; try again later")
            _wait_for_turn()
            with _llm_slots:
                try:
                    return fn(*args, **kwargs)
                except Exception as e:
                    if not _is_rate_limit(e):
                        raise
                    if attempt == LLM_RATE_LIMIT_RETRIES:
                        _trip_breaker()
                        raise
            wait = min(4 * 2 ** attempt, 60) + random.random()  # sleep without holding a slot
            print(f"[pipeline] LLM rate limit (429), retrying in {wait:.0f}s")
            time.sleep(wait)
    return wrapper


# --------------------------------------------------------------------------- #
# Judges (Yanfei's code, with stubs until it's ready)
# --------------------------------------------------------------------------- #
def _stub_judge(name: str):
    def judge(cited: CitedSentence, evidence: EvidenceSet) -> Verdict:
        return Verdict(
            sentence_id=cited.sentence_id,
            label="CANT_TELL",
            confidence=0.0,
            evidence_quote=evidence.evidence[0].text if evidence.evidence else None,
            explanation=f"{name.upper()} judge not connected yet (stub).",
            judge=name,
        )
    return judge


def _stub_candidate_judge(sentence: str, evidence: list[dict]) -> dict:
    return {"label": "NOT_MENTIONED", "confidence": 0.0}


# --------------------------------------------------------------------------- #
# Judge cache: same inputs + same model + same judge code -> same answer, no LLM call.
# Makes demos fast and repeatable (warm it with `python -m backend.warm_cache`).
# --------------------------------------------------------------------------- #
LLM_CACHE = os.getenv("LLM_CACHE", "1") != "0"
_BACKEND = Path(__file__).resolve().parent
_JUDGE_FILE = _BACKEND / "judge_llm.py"
_NLI_FILE = _BACKEND / "judge_nli.py"


def _judge_fingerprint(name: str = "llm") -> str:
    """Changes whenever the judge's code or model changes, so old cached answers stop matching.
    NLI judges also depend on judge_llm.py (LLM coaching) and the NLI model."""
    files = [_JUDGE_FILE] + ([_NLI_FILE] if "nli" in name else [])
    code = b"".join(f.read_bytes() for f in files if f.exists())
    env = ["LLM_MODEL"] + (["NLI_MODEL_ID", "NLI_MODEL_PATH", "NLI_USE_LLM_COACHING"] if "nli" in name else [])
    return hashlib.sha256(code + "|".join(os.getenv(k, "") for k in env).encode()).hexdigest()[:16]


def _nli_uses_llm() -> bool:
    """judge_nli asks the LLM to write its explanation unless NLI_USE_LLM_COACHING=0 or no key."""
    return os.getenv("NLI_USE_LLM_COACHING", "1") != "0" and bool(
        os.getenv("LLM_API_KEY") or os.getenv("OPENAI_API_KEY"))


def _plain(x):
    return x.model_dump() if hasattr(x, "model_dump") else x


def cached_judge(name: str, fn: Callable) -> Callable:
    @functools.wraps(fn)
    def wrapper(*args):
        if not LLM_CACHE:
            return fn(*args)
        raw = json.dumps([name, _judge_fingerprint(name), [_plain(a) for a in args]], sort_keys=True, default=str)
        key = "judge:" + hashlib.sha256(raw.encode()).hexdigest()
        hit = cache_get(key)
        if hit is not None:
            return Verdict(**hit) if name in ("llm", "nli") else hit
        result = fn(*args)  # errors are raised, never cached
        cache_set(key, _plain(result))
        return result
    return wrapper


def load_judges() -> dict[str, Callable]:
    judges: dict[str, Callable] = {
        "llm": _stub_judge("llm"),
        "nli": _stub_judge("nli"),
        "candidate_llm": _stub_candidate_judge,
        "candidate_nli": _stub_candidate_judge,
    }
    try:
        from backend.judge_llm import judge_llm
        judges["llm"] = cached_judge("llm", rate_limited(judge_llm))
    except Exception:  # missing file, or an error inside it
        print("[pipeline] backend.judge_llm.judge_llm not found: using stub")
    try:
        from backend.judge_llm import judge_candidate
        judges["candidate_llm"] = cached_judge("candidate_llm", rate_limited(judge_candidate))
    except Exception:  # missing file, or an error inside it
        print("[pipeline] backend.judge_llm.judge_candidate not found: using stub")
    try:
        from backend.judge_nli import judge_nli
        # paced like the LLM judge only when it calls the LLM for coaching (else it's local + fast)
        judges["nli"] = cached_judge("nli", rate_limited(judge_nli) if _nli_uses_llm() else judge_nli)
    except Exception:  # missing file, or an error inside it
        print("[pipeline] backend.judge_nli.judge_nli not found: using stub")
    try:
        from backend.judge_nli import judge_candidate as judge_candidate_nli
        judges["candidate_nli"] = cached_judge("candidate_nli", judge_candidate_nli)  # local only
    except Exception:
        judges["candidate_nli"] = judges["candidate_llm"]
    return judges


JUDGES = load_judges()


# --------------------------------------------------------------------------- #
# Per-citation processing
# --------------------------------------------------------------------------- #
def _cant_tell(sid: str, explanation: str, judge: str) -> Verdict:
    return Verdict(sentence_id=sid, label="CANT_TELL", confidence=0.0, explanation=explanation, judge=judge)


def _judge_one(judge_name: str, cited: CitedSentence, evidence: EvidenceSet, match: PaperMatch) -> Verdict:
    if not match.matched:
        return _cant_tell(cited.sentence_id, "Source not found", judge_name)
    if not evidence.evidence:
        return _cant_tell(cited.sentence_id, "Only metadata is available for this paper (no abstract).", judge_name)
    try:
        return JUDGES[judge_name](cited, evidence)
    except Exception as e:
        print(f"[pipeline] {judge_name} judge failed on {cited.sentence_id}: {e}")
        return _cant_tell(cited.sentence_id, "The judge failed on this citation; please try again.", judge_name)


def is_flagged(verdict: Verdict, match: PaperMatch) -> bool:
    return verdict.label in FLAG_LABELS or not match.matched


def process_one(cited: CitedSentence, match: PaperMatch, judge: str, find_fixes: bool) -> CheckResult:
    # Step 3: retrieve
    evidence = EvidenceSet(sentence_id=cited.sentence_id)
    if match.matched and match.paper:
        evidence.evidence = [Evidence(**e) for e in retrieve_evidence(cited.sentence, match.paper.model_dump())]

    # Step 4: judge
    primary = "nli" if judge == "nli" else "llm"
    verdict = _judge_one(primary, cited, evidence, match)
    verdict_nli = _judge_one("nli", cited, evidence, match) if judge == "both" else None

    # Step 5: fix
    fix: Optional[FixSuggestion]
    if not is_flagged(verdict, match):
        fix = FixSuggestion(sentence_id=cited.sentence_id, status="skipped")
    elif find_fixes:
        fix = _find_fixes(
            cited, verdict, JUDGES[f"candidate_{primary}"],
            paper_found=match.matched, exclude=match.paper,
        )
    else:
        fix = None  # frontend loads it on demand via POST /fix

    return CheckResult(
        cited_sentence=cited, paper_match=match, evidence=evidence,
        verdict=verdict, verdict_nli=verdict_nli, fix=fix,
    )


# --------------------------------------------------------------------------- #
# Public functions
# --------------------------------------------------------------------------- #
def run_check(
    text: str,
    judge: str = "llm",
    find_fixes: bool = True,
    progress: Optional[Callable[[int, int], None]] = None,
) -> dict:
    cited_list = extract_cited_sentences(text)

    # Step 2: look up each UNIQUE reference once, in parallel
    unique_refs = list(dict.fromkeys(c.reference_raw for c in cited_list))
    with ThreadPoolExecutor(max_workers=MAX_WORKERS) as pool:
        matches = dict(zip(unique_refs, pool.map(lookup_paper, unique_refs)))

    # Steps 3–5 per citation, in parallel (LLM calls are slow)
    results: list[CheckResult] = [None] * len(cited_list)  # type: ignore
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = {
            pool.submit(process_one, c, matches[c.reference_raw], judge, find_fixes): i
            for i, c in enumerate(cited_list)
        }
        for done, fut in enumerate(as_completed(futures), start=1):
            results[futures[fut]] = fut.result()
            if progress:
                progress(done, len(cited_list))

    summary = {"total": len(results), **{lab: 0 for lab in LABELS}, "fixes_found": 0}
    for r in results:
        summary[r.verdict.label] += 1
        if r.fix and r.fix.status == "found":
            summary["fixes_found"] += 1

    response = CheckResponse(document_id=uuid.uuid4().hex[:8], summary=summary, results=results)
    return response.model_dump()


def run_fix(cited: CitedSentence, verdict: Verdict) -> dict:
    """On-demand fix for one sentence (POST /fix)."""
    match = lookup_paper(cited.reference_raw)  # cached, so cheap after /check
    judge_fn = JUDGES["candidate_nli" if verdict.judge == "nli" else "candidate_llm"]
    fix = _find_fixes(cited, verdict, judge_fn, paper_found=match.matched, exclude=match.paper)
    return fix.model_dump()
