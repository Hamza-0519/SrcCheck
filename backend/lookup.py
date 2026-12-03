"""Step 2: find the real paper behind a reference entry. Owner: Helya.

Main entry points:
    lookup_paper(reference_raw) -> PaperMatch
    search_papers(query, n)     -> list[Paper]      (used by fix.py)

Order: OpenAlex (needs free OPENALEX_API_KEY) -> Semantic Scholar -> Crossref.
"""
from __future__ import annotations

import os
import re
from typing import Optional

from dotenv import load_dotenv
from rapidfuzz import fuzz

from backend import fulltext
from backend.extract import normalise_name
from backend.http_cache import get_json
from backend.schemas import Paper, PaperMatch

load_dotenv()

OPENALEX = "https://api.openalex.org/works"
S2 = "https://api.semanticscholar.org/graph/v1/paper"
CROSSREF = "https://api.crossref.org/works"
MATCH_THRESHOLD = 0.7
MIN_TITLE_SIM = 85   # a search result whose title is less similar than this is a different paper

OPENALEX_SELECT = (
    "id,doi,display_name,publication_year,authorships,primary_location,"
    "abstract_inverted_index,open_access,best_oa_location"
)
S2_FIELDS = "title,authors,year,abstract,externalIds,venue,openAccessPdf"

DOI_RE = re.compile(r"10\.\d{4,9}/[^\s\"<>]+", re.IGNORECASE)


# --------------------------------------------------------------------------- #
# 1. Parse the reference string
# --------------------------------------------------------------------------- #
def parse_reference(raw: str) -> dict:
    """Best-effort parse of an APA or IEEE entry -> {title, surnames, year, doi}."""
    out: dict = {"title": None, "surnames": [], "year": None, "doi": None}

    m = DOI_RE.search(raw)
    if m:
        out["doi"] = m.group(0).rstrip(".,;)")

    ym = re.search(r"\(((?:19|20)\d{2})[a-z]?\)", raw) or re.search(r"\b((?:19|20)\d{2})\b", raw)
    if ym:
        out["year"] = int(ym.group(1))

    quoted = re.search(r"[“\"](.+?)[,.]?[”\"]", raw)
    if quoted:  # IEEE: [1] J. Lee and K. Tan, "Title," Journal, ...
        out["title"] = quoted.group(1).strip()
        head = raw[: quoted.start()]
        out["surnames"] = re.findall(r"(?:[A-Z]\.\s*-?)+\s*([A-Z][A-Za-zÀ-ÿ'’\-]+)", head)
    else:  # APA: Lee, J., & Tan, K. (2021). Title. Journal, 24(3), 1–10.
        # Title ends at . ? ! followed by a capital/digit (the journal) or the end, but not at an
        # abbreviation like "U.S." (single capital before the dot): "...among U.S. adolescents..."
        tm = re.search(
            r"\((?:(?:19|20)\d{2}[a-z]?|n\.d\.)[^)]*\)\.\s*(.+?(?:[?!]|(?<!\b[A-Z])\.))(?=\s+[A-Z0-9(\[]|\s*$)",
            raw,
        )
        if tm:
            out["title"] = tm.group(1).rstrip(".").strip()
        head = raw.split("(")[0]
        out["surnames"] = re.findall(r"([A-Z][A-Za-zÀ-ÿ'’\-]+(?:\s[A-Z][A-Za-zÀ-ÿ'’\-]+)?),\s*[A-Z]\.", head)
    return out


# --------------------------------------------------------------------------- #
# 2. Convert API records to our Paper format
# --------------------------------------------------------------------------- #
def rebuild_abstract(inverted_index: Optional[dict]) -> Optional[str]:
    """OpenAlex stores abstracts as {word: [positions]}. Turn it back into text."""
    if not inverted_index:
        return None
    positions = [(pos, word) for word, poses in inverted_index.items() for pos in poses]
    return " ".join(word for _, word in sorted(positions))


def _bare_doi(doi: Optional[str]) -> Optional[str]:
    return re.sub(r"^https?://(dx\.)?doi\.org/", "", doi, flags=re.I) if doi else None


def openalex_to_paper(w: dict) -> Paper:
    loc = w.get("primary_location") or {}
    oa = w.get("open_access") or {}
    best = w.get("best_oa_location") or {}
    return Paper(
        title=w.get("display_name") or w.get("title") or "",
        authors=[a["author"]["display_name"] for a in w.get("authorships", []) if a.get("author")],
        year=w.get("publication_year"),
        doi=_bare_doi(w.get("doi")),
        openalex_id=(w.get("id") or "").rsplit("/", 1)[-1] or None,
        venue=(loc.get("source") or {}).get("display_name"),
        abstract=rebuild_abstract(w.get("abstract_inverted_index")),
        open_access_url=oa.get("oa_url") or best.get("pdf_url") or best.get("landing_page_url"),
        full_text_available=False,  # set by _finish() when backend/fulltext.py gets the PDF
    )


def s2_to_paper(p: dict) -> Paper:
    return Paper(
        title=p.get("title") or "",
        authors=[a.get("name", "") for a in p.get("authors", [])],
        year=p.get("year"),
        doi=(p.get("externalIds") or {}).get("DOI"),
        venue=p.get("venue") or None,
        abstract=p.get("abstract"),
        open_access_url=(p.get("openAccessPdf") or {}).get("url"),
    )


def crossref_to_paper(it: dict) -> Paper:
    year = None
    for k in ("published-print", "published-online", "issued"):
        parts = (it.get(k) or {}).get("date-parts") or [[None]]
        if parts[0][0]:
            year = parts[0][0]
            break
    abstract = it.get("abstract")
    if abstract:
        abstract = re.sub(r"<[^>]+>", " ", abstract)        # strip JATS XML tags
        abstract = re.sub(r"\s+", " ", abstract).strip()
        abstract = re.sub(r"^Abstract\s+", "", abstract)
    return Paper(
        title=(it.get("title") or [""])[0],
        authors=[f"{a.get('given', '')} {a.get('family', '')}".strip() for a in it.get("author", [])],
        year=year,
        doi=it.get("DOI"),
        venue=(it.get("container-title") or [None])[0],
        abstract=abstract,
    )


# --------------------------------------------------------------------------- #
# 3. API calls
# --------------------------------------------------------------------------- #
def _oa_params(extra: dict) -> dict:
    params = {"select": OPENALEX_SELECT, **extra}
    key = os.getenv("OPENALEX_API_KEY")
    if key:
        params["api_key"] = key
    return params


def _s2_headers() -> dict:
    key = os.getenv("SEMANTIC_SCHOLAR_API_KEY")
    return {"x-api-key": key} if key else {}


def _crossref_params(extra: dict) -> dict:
    email = os.getenv("CONTACT_EMAIL")
    return {**extra, **({"mailto": email} if email else {})}


def openalex_by_doi(doi: str) -> Optional[Paper]:
    w = get_json(f"{OPENALEX}/https://doi.org/{doi}", _oa_params({}))
    return openalex_to_paper(w) if w else None


def openalex_search(query: str, n: int = 5, need_abstract: bool = False, min_citations: int = 0) -> list[Paper]:
    extra = {"search": query, "per-page": n}
    filters = (["has_abstract:true"] if need_abstract else []) + (
        [f"cited_by_count:>{min_citations - 1}"] if min_citations > 0 else []
    )
    if filters:
        extra["filter"] = ",".join(filters)
    data = get_json(OPENALEX, _oa_params(extra))
    return [openalex_to_paper(w) for w in (data or {}).get("results", [])]


def s2_by_doi(doi: str) -> Optional[Paper]:
    p = get_json(f"{S2}/DOI:{doi}", {"fields": S2_FIELDS}, headers=_s2_headers())
    return s2_to_paper(p) if p else None


def s2_search(query: str, n: int = 5, min_citations: int = 0) -> list[Paper]:
    params = {"query": query, "limit": n, "fields": S2_FIELDS}
    if min_citations > 0:
        params["minCitationCount"] = min_citations
    data = get_json(f"{S2}/search", params, headers=_s2_headers())
    return [s2_to_paper(p) for p in (data or {}).get("data", [])]


def crossref_by_doi(doi: str) -> Optional[Paper]:
    data = get_json(f"{CROSSREF}/{doi}", _crossref_params({}))
    return crossref_to_paper(data["message"]) if data and "message" in data else None


def crossref_search(raw_reference: str, n: int = 5) -> list[Paper]:
    data = get_json(CROSSREF, _crossref_params({"query.bibliographic": raw_reference, "rows": n}))
    return [crossref_to_paper(it) for it in ((data or {}).get("message") or {}).get("items", [])]


# --------------------------------------------------------------------------- #
# 4. Scoring a candidate
# --------------------------------------------------------------------------- #
def _author_hit(surnames: list[str], paper: Paper) -> Optional[bool]:
    if not surnames or not paper.authors:
        return None  # can't tell
    target = normalise_name(surnames[0])
    last_names = [normalise_name(a.split()[-1]) for a in paper.authors if a.split()]
    return any(fuzz.ratio(target, ln) >= 85 for ln in last_names)


def score_candidate(parsed: dict, raw: str, paper: Paper) -> tuple[float, list[str]]:
    """Return (confidence 0–1, problems)."""
    problems: list[str] = []
    if parsed["title"]:
        title_sim = fuzz.token_sort_ratio(parsed["title"].lower(), paper.title.lower()) / 100
    else:  # couldn't parse a title: compare against the whole reference string
        title_sim = fuzz.partial_ratio(paper.title.lower(), raw.lower()) / 100

    if parsed["year"] and paper.year:
        diff = abs(parsed["year"] - paper.year)
        year_score = 1.0 if diff == 0 else 0.5 if diff == 1 else 0.0  # ±1: preprint vs published
        if diff:
            problems.append("year_mismatch")
    else:
        year_score = 0.5

    hit = _author_hit(parsed["surnames"], paper)
    author_score = 0.5 if hit is None else 1.0 if hit else 0.0
    if hit is False:
        problems.append("author_mismatch")

    return round(0.6 * title_sim + 0.2 * year_score + 0.2 * author_score, 3), problems


# --------------------------------------------------------------------------- #
# 5. Main function
# --------------------------------------------------------------------------- #
def lookup_paper(reference_raw: Optional[str]) -> PaperMatch:
    if not reference_raw:
        return PaperMatch(reference_raw=None, matched=False, problems=["no_reference_entry", "not_found"])

    parsed = parse_reference(reference_raw)

    # a) DOI: direct hit is the strongest evidence
    if parsed["doi"]:
        for fetch in (openalex_by_doi, s2_by_doi, crossref_by_doi):
            paper = fetch(parsed["doi"])
            if paper:
                _, problems = score_candidate(parsed, reference_raw, paper)
                return _finish(reference_raw, paper, 0.98, problems)

    # b) Search by title (or the whole string), best-scoring candidate wins
    query = parsed["title"] or reference_raw[:300]
    best: tuple[float, Optional[Paper], list[str]] = (0.0, None, [])
    for search in (
        lambda: openalex_search(query),
        lambda: s2_search(query),
        lambda: crossref_search(reference_raw),
    ):
        for paper in search():
            if parsed["title"] and fuzz.token_sort_ratio(parsed["title"].lower(), paper.title.lower()) < MIN_TITLE_SIM:
                continue  # titles too different: not the cited paper
            conf, problems = score_candidate(parsed, reference_raw, paper)
            if conf > best[0]:
                best = (conf, paper, problems)
        if best[0] >= 0.85:  # good enough, don't hit the next API
            break

    conf, paper, problems = best
    if paper is None or conf < MATCH_THRESHOLD:
        return PaperMatch(reference_raw=reference_raw, matched=False, match_confidence=conf, problems=["not_found"])
    return _finish(reference_raw, paper, conf, problems)


def _finish(raw: str, paper: Paper, conf: float, problems: list[str]) -> PaperMatch:
    # Fill a missing abstract from another source if we can (OpenAlex sometimes lacks it)
    if not paper.abstract and paper.doi:
        for fetch in (s2_by_doi, crossref_by_doi):
            other = fetch(paper.doi)
            if other and other.abstract:
                paper.abstract = other.abstract
                break
    if not paper.abstract:
        problems = problems + ["no_abstract"]
    # Open-access full text (cached; never raises). retrieve.py reads it again from the cache.
    if os.getenv("FULL_TEXT", "1") != "0" and fulltext.fetch_full_text(paper.model_dump()):
        paper.full_text_available = True
    return PaperMatch(reference_raw=raw, matched=True, match_confidence=conf, paper=paper, problems=problems)


def search_papers(query: str, n: int = 20, min_citations: Optional[int] = None) -> list[Paper]:
    """Candidate papers for the fix feature: OpenAlex + Semantic Scholar, with abstracts, de-duplicated.

    Only papers cited at least FIX_MIN_CITATIONS times (default 5): on Day 4 every weak suggestion
    (a hijacked journal, a newsletter item, brand-new papers in obscure venues) had 0 citations.
    """
    if min_citations is None:
        min_citations = int(os.getenv("FIX_MIN_CITATIONS", "5"))
    seen: set[str] = set()
    out: list[Paper] = []
    candidates = openalex_search(query, n=n, need_abstract=True, min_citations=min_citations)
    candidates += s2_search(query, n=10, min_citations=min_citations)
    for paper in candidates:
        if not paper.abstract:
            continue
        # Same paper can have 2 DOIs (e.g. a journal's English + Portuguese editions): match titles too
        doi, title = (paper.doi or "").lower(), normalise_name(paper.title)[:80]
        if (doi and doi in seen) or title in seen:
            continue
        seen.update(k for k in (doi, title) if k)
        out.append(paper)
    return out
