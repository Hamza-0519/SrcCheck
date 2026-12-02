"""Step 5: "Fix it for me", find real papers that DO support the sentence. Owner: Helya.

    find_fixes(cited, verdict, judge_fn, paper_found=True, exclude=None) -> FixSuggestion

judge_fn is Yanfei's judge_candidate(sentence: str, evidence: list[dict]) -> {"label", "confidence", ...}
RULE: never suggest a paper the judge didn't label SUPPORTS.
"""
from __future__ import annotations

import os
import re
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from typing import Callable, Optional

from rapidfuzz import fuzz

from backend.extract import NARRATIVE_RE, normalise_name, strip_citations
from backend.lookup import search_papers
from backend.retrieve import retrieve_evidence
from backend.schemas import AlternativeSource, CitedSentence, FixSuggestion, Paper, Verdict

RERANK_MODEL = "cross-encoder/ms-marco-MiniLM-L-6-v2"
N_CANDIDATES = 20
N_RERANKED = 5
MAX_SUGGESTIONS = 3

STOPWORDS = set(
    """a an the and or but of in on at to for with by from as is are was were be been being this that these
    those it its their they them there than then so such can could may might will would should shall do does
    did has have had not no also very more most less many much some any all each both among between into over
    under about after before during while who whom which what when where why how our we us you your i
    increase increases increased increasing decrease decreases reduce reduces reduced improve improves improved
    cause causes caused lead leads led show shows showed shown prove proves proved suggest suggests found find
    finds study studies research evidence report reports reported linked link associated association effect effects
    affect affects significantly significant strongly greatly
    according main major key often usually generally however therefore other others one two three four five
    six seven eight nine ten heavy light short long daily regular lower higher poorer better worse fewer
    good bad high low get gets got make makes made take takes""".split()
)


def threshold() -> float:
    return float(os.getenv("FIX_CONFIDENCE_THRESHOLD", "0.7"))


def build_query(sentence: str, max_terms: int = 7) -> str:
    """'Social media use increases anxiety among teenagers (Lee, 2021).' -> 'social media use anxiety teenagers'

    Narrative citations are removed entirely ('Ahmad (2022) proves...' must not search for 'ahmad'),
    and terms may contain digits ('covid-19').
    """
    text = strip_citations(NARRATIVE_RE.sub("", sentence))
    words = re.findall(r"[A-Za-z][A-Za-z0-9\-]*[A-Za-z0-9]", text.lower())
    terms: list[str] = []
    for w in words:
        if w not in STOPWORDS and len(w) > 2 and w not in terms:
            terms.append(w)
    return " ".join(terms[:max_terms])


@lru_cache(maxsize=1)
def get_reranker():
    try:
        from sentence_transformers import CrossEncoder
    except ImportError:
        print("[fix] sentence-transformers not installed: using fuzzy rerank fallback")
        return None
    return CrossEncoder(RERANK_MODEL)


def rerank(claim: str, papers: list[Paper], top: int = N_RERANKED) -> list[Paper]:
    if not papers:
        return []
    docs = [f"{p.title}. {(p.abstract or '')[:1500]}" for p in papers]
    model = get_reranker()
    if model is not None:
        scores = model.predict([(claim, d) for d in docs])
    else:
        scores = [fuzz.token_set_ratio(claim.lower(), d.lower()) for d in docs]
    ranked = sorted(zip(papers, scores), key=lambda x: float(x[1]), reverse=True)
    return [p for p, _ in ranked[:top]]


def _same_paper(a: Paper, b: Paper) -> bool:
    if a.doi and b.doi and a.doi.lower() == b.doi.lower():
        return True
    if a.openalex_id and a.openalex_id == b.openalex_id:
        return True
    return fuzz.ratio(normalise_name(a.title), normalise_name(b.title)) >= 95


def find_fixes(
    cited: CitedSentence,
    verdict: Verdict,
    judge_fn: Callable[[str, list[dict]], dict],
    paper_found: bool = True,
    exclude: Optional[Paper] = None,
) -> FixSuggestion:
    # 1. Skip citations that aren't flagged
    if verdict.label == "SUPPORTS" or (verdict.label == "CANT_TELL" and paper_found):
        return FixSuggestion(sentence_id=cited.sentence_id, status="skipped")

    claim = strip_citations(cited.sentence)

    # 2. Search query
    query = build_query(cited.sentence)
    if not query:
        return FixSuggestion(sentence_id=cited.sentence_id, status="none_found", search_query=query)

    # 3. Candidates (excluding the originally cited paper)
    candidates = [p for p in search_papers(query, n=N_CANDIDATES) if not (exclude and _same_paper(p, exclude))]

    # 4. Rerank, keep top 5
    top = rerank(claim, candidates)

    # 5. Retrieve evidence + judge each candidate in parallel
    def check(paper: Paper) -> Optional[AlternativeSource]:
        evidence = retrieve_evidence(cited.sentence, paper.model_dump())
        if not evidence:
            return None
        try:
            result = judge_fn(cited.sentence, evidence)
        except Exception as e:  # a failing judge must never produce a suggestion
            print(f"[fix] judge failed on '{paper.title[:50]}': {e}")
            return None
        conf = float(result.get("confidence", 0))
        if result.get("label") != "SUPPORTS" or conf < threshold():
            return None
        return AlternativeSource(
            paper=paper,
            evidence_quote=result.get("evidence_quote") or evidence[0]["text"],
            label="SUPPORTS",
            confidence=conf,
            note=result.get("note"),
        )

    with ThreadPoolExecutor(max_workers=5) as pool:
        checked = [r for r in pool.map(check, top) if r is not None]

    # 6. Up to 3, highest confidence first
    checked.sort(key=lambda a: a.confidence, reverse=True)
    checked = checked[:MAX_SUGGESTIONS]
    return FixSuggestion(
        sentence_id=cited.sentence_id,
        status="found" if checked else "none_found",
        search_query=query,
        alternative_sources=checked,
    )
