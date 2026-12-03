"""Step 3: pick the paper sentences most relevant to the claim. Owner: Helya.

    retrieve_evidence(sentence, paper, k=3) -> list[dict]   # {"text", "score", "source"}

Works for ANY paper dict (cited paper or fix-step candidate).
"""
from __future__ import annotations

import re
from functools import lru_cache
from typing import Optional

from rapidfuzz import fuzz

from backend import fulltext
from backend.extract import split_sentences, strip_citations

EMBED_MODEL = "sentence-transformers/all-MiniLM-L6-v2"   # small + fast; swap later if needed


@lru_cache(maxsize=1)
def get_embedder():
    """Load the embedding model ONCE. Returns None if sentence-transformers isn't installed."""
    try:
        from sentence_transformers import SentenceTransformer
    except ImportError:
        print("[retrieve] sentence-transformers not installed: using fuzzy-match fallback")
        return None
    return SentenceTransformer(EMBED_MODEL)


MAX_FULL_TEXT_SENTENCES = 250   # embedded per paper, after a cheap word-overlap pre-filter
_WORD = re.compile(r"[a-z][a-z0-9\-]+")


def _is_noise(s: str) -> bool:
    """PDF junk: short lines, table rows, headers/footers, URLs, overly long run-ons."""
    if len(s) < 30 or len(s) > 600 or len(s.split()) < 5:
        return True
    letters = sum(c.isalpha() for c in s)
    if letters / len(s) < 0.6:                      # tables, numbers, symbols
        return True
    if re.search(r"https?://|doi\.org|©|all rights reserved|downloaded from|creative commons|licen[cs]e", s, re.I):
        return True
    if _FRONT_MATTER.match(s):                      # "Citation: Kross E, ..." / "Received: ..."
        return True
    return len(_AFFILIATION.findall(s)) >= 2        # "Ethan Kross1*, Philippe Verduyn2, ..."


_FRONT_MATTER = re.compile(
    r"\s*(citation|editor|academic editor|received|accepted|published|copyright|funding|competing interests"
    r"|data availability|correspondence|author contributions|e-?mail|keywords)\b\s*:", re.I)
_AFFILIATION = re.compile(r"[A-Z][a-z]+\d+\*?,?\s")


def _full_text_sentences(claim: str, full_text: str, abstract_sents: set[str], title: str = "") -> list[str]:
    """Body sentences worth judging; drops PDF junk, front matter and the paper's own title header."""
    sents = [s for s in split_sentences(full_text)
             if not _is_noise(s) and s not in abstract_sents and not (title and title in s.lower())]
    if len(sents) <= MAX_FULL_TEXT_SENTENCES:
        return sents
    claim_words = set(_WORD.findall(claim.lower()))
    scored = sorted(sents, key=lambda s: len(claim_words & set(_WORD.findall(s.lower()))), reverse=True)
    return scored[:MAX_FULL_TEXT_SENTENCES]


def _paper_sentences(paper: dict, full_text: Optional[str], claim: str = "") -> list[tuple[str, str]]:
    sents: list[tuple[str, str]] = []
    if paper.get("abstract"):
        sents += [(s, "abstract") for s in split_sentences(paper["abstract"]) if len(s.split()) >= 4]
    if full_text:
        abstract_sents = {s for s, _ in sents}
        sents += [(s, "full_text") for s in _full_text_sentences(claim, full_text, abstract_sents,
                                                                       (paper.get("title") or "").lower())]
    return sents


@lru_cache(maxsize=128)  # ~40 papers per check (cited + fix candidates)
def _encode(sentences: tuple[str, ...]):
    """Embeddings for one paper's sentences, reused when several citations share a paper."""
    return get_embedder().encode(list(sentences), convert_to_tensor=True, normalize_embeddings=True)


def retrieve_evidence(sentence: str, paper: dict, k: int = 3, full_text: Optional[str] = None) -> list[dict]:
    claim = strip_citations(sentence)
    paper = paper or {}
    if full_text is None and paper.get("full_text_available"):
        full_text = fulltext.fetch_full_text(paper)  # cache hit: lookup already fetched it
    sents = _paper_sentences(paper, full_text, claim)
    if not sents:
        return []

    model = get_embedder()
    if model is not None:
        from sentence_transformers import util

        claim_emb = model.encode(claim, convert_to_tensor=True, normalize_embeddings=True)
        sent_emb = _encode(tuple(s for s, _ in sents))
        scores = util.cos_sim(claim_emb, sent_emb)[0].tolist()
    else:
        scores = [fuzz.token_set_ratio(claim.lower(), s.lower()) / 100 for s, _ in sents]

    ranked = sorted(zip(sents, scores), key=lambda x: x[1], reverse=True)[:k]
    return [{"text": s, "score": round(float(sc), 3), "source": src} for (s, src), sc in ranked]
