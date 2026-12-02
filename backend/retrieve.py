"""Step 3: pick the paper sentences most relevant to the claim. Owner: Helya.

    retrieve_evidence(sentence, paper, k=3) -> list[dict]   # {"text", "score", "source"}

Works for ANY paper dict (cited paper or fix-step candidate).
"""
from __future__ import annotations

from functools import lru_cache
from typing import Optional

from rapidfuzz import fuzz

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


def _paper_sentences(paper: dict, full_text: Optional[str]) -> list[tuple[str, str]]:
    sents: list[tuple[str, str]] = []
    if paper.get("abstract"):
        sents += [(s, "abstract") for s in split_sentences(paper["abstract"]) if len(s.split()) >= 4]
    if full_text:
        sents += [(s, "full_text") for s in split_sentences(full_text) if len(s.split()) >= 4]
    return sents


def retrieve_evidence(sentence: str, paper: dict, k: int = 3, full_text: Optional[str] = None) -> list[dict]:
    claim = strip_citations(sentence)
    sents = _paper_sentences(paper or {}, full_text)
    if not sents:
        return []

    model = get_embedder()
    if model is not None:
        from sentence_transformers import util

        claim_emb = model.encode(claim, convert_to_tensor=True, normalize_embeddings=True)
        sent_emb = model.encode([s for s, _ in sents], convert_to_tensor=True, normalize_embeddings=True)
        scores = util.cos_sim(claim_emb, sent_emb)[0].tolist()
    else:
        scores = [fuzz.token_set_ratio(claim.lower(), s.lower()) / 100 for s, _ in sents]

    ranked = sorted(zip(sents, scores), key=lambda x: x[1], reverse=True)[:k]
    return [{"text": s, "score": round(float(sc), 3), "source": src} for (s, src), sc in ranked]
