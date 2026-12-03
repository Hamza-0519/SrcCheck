"""Open-access full text: download, parse and cache a paper's PDF. Owner: Helya.

    fetch_full_text(paper: dict) -> Optional[str]

Tries, in order: the paper's open_access_url (following the journal page's `citation_pdf_url`
meta tag when it's an HTML landing page), OpenAlex's PDF links for the work (free singleton call),
arXiv, Unpaywall (only when CONTACT_EMAIL is set), then PMC's open-access XML via NCBI E-utilities. Returns cleaned body text without the
paper's own reference list, capped at MAX_CHARS, or None. Never raises.

Results AND failures are cached in backend/cache.sqlite (`fulltext:<doi or url>`), failures for
FAILURE_TTL seconds, so a paywalled paper doesn't cost an 8 s timeout on every check.
"""
from __future__ import annotations

import html
import io
import logging
import os
import re
import time
from typing import Optional
from urllib.parse import urljoin

import requests

from backend.http_cache import cache_get, cache_set, get_json

TIMEOUT = 8                     # seconds, for the whole download
MAX_BYTES = 8 * 1024 * 1024     # 8 MB
MAX_CHARS = 40_000
MIN_CHARS = 500                 # less than this isn't usable full text
FAILURE_TTL = 24 * 3600         # retry failed papers after a day
MAX_PAGES = 40

logging.getLogger("pypdf").setLevel(logging.ERROR)  # font warnings on some PDFs are noise

UA = {"User-Agent": "citecheck-hackathon/0.1 (open-access full-text reader)"}
OPENALEX = "https://api.openalex.org/works"

_REF_HEADING = re.compile(
    r"^\s*(?:\d+\.?\s*)?(references|reference list|bibliography|literature cited|works cited|references and notes)\s*:?\s*$",
    re.IGNORECASE | re.MULTILINE,
)
_PDF_META = re.compile(  # attribute order and quoting vary (ACL Anthology: name=citation_pdf_url)
    r"""<meta[^>]+name=["']?citation_pdf_url["']?[^>]+content=["']([^"']+)["']"""
    r"""|<meta[^>]+content=["']([^"']+)["'][^>]+name=["']?citation_pdf_url\b""",
    re.IGNORECASE,
)
EFETCH = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"


# --------------------------------------------------------------------------- #
# Text cleaning
# --------------------------------------------------------------------------- #
def strip_references(text: str) -> str:
    """Cut the paper's own bibliography: everything after the LAST references-style heading,
    but only if that heading is in the second half (an early 'References' is a table of contents)."""
    matches = [m for m in _REF_HEADING.finditer(text) if m.start() > len(text) * 0.5]
    return text[: matches[-1].start()] if matches else text


def clean_text(raw: str) -> str:
    text = strip_references(raw)
    text = re.sub(r"(\w)-\n(\w)", r"\1\2", text)          # "experi-\nment" -> "experiment"
    text = re.sub(r"\s*\n\s*", " ", text)                  # line breaks -> spaces
    text = re.sub(r"[ \t ]{2,}", " ", text).strip()
    return text[:MAX_CHARS]


def pdf_to_text(data: bytes) -> Optional[str]:
    try:
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(data))
        pages = [(p.extract_text() or "") for p in reader.pages[:MAX_PAGES]]
    except Exception as e:  # corrupt / encrypted PDF
        print(f"[fulltext] couldn't parse PDF: {e}")
        return None
    text = clean_text("\n".join(pages))
    return text if len(text) >= MIN_CHARS else None


# --------------------------------------------------------------------------- #
# Downloading
# --------------------------------------------------------------------------- #
def _download(url: str) -> tuple[Optional[bytes], str]:
    """GET with an overall deadline and size cap. Returns (bytes or None, content-type)."""
    deadline = time.monotonic() + TIMEOUT
    try:
        with requests.get(url, headers=UA, timeout=TIMEOUT, stream=True, allow_redirects=True) as r:
            if r.status_code != 200:
                return None, ""
            ctype = r.headers.get("Content-Type", "").lower()
            if int(r.headers.get("Content-Length") or 0) > MAX_BYTES:
                return None, ctype
            chunks, size = [], 0
            for chunk in r.iter_content(64 * 1024):
                size += len(chunk)
                if size > MAX_BYTES or time.monotonic() > deadline:
                    return None, ctype
                chunks.append(chunk)
            return b"".join(chunks), ctype
    except requests.RequestException:
        return None, ""


def _pdf_from_url(url: str) -> Optional[str]:
    """Text from a URL that is a PDF, or an HTML landing page pointing to one."""
    data, ctype = _download(url)
    if not data:
        return None
    if data[:5] == b"%PDF-":
        return pdf_to_text(data)
    if "html" in ctype or data.lstrip()[:1] == b"<":
        m = _PDF_META.search(data[:200_000].decode("utf-8", errors="ignore"))
        if m:
            pdf_url = urljoin(url, m.group(1) or m.group(2))
            pdf, _ = _download(pdf_url)
            if pdf and pdf[:5] == b"%PDF-":
                return pdf_to_text(pdf)
    return None


def pmc_text(pmcid: str) -> Optional[str]:
    """Body text of a PMC open-access-subset article via NCBI's official E-utilities API
    (pmc.ncbi.nlm.nih.gov itself blocks scripts). Articles outside the text-mining subset come
    back without a <body>, so they return None."""
    data, _ = _download(f"{EFETCH}?db=pmc&id={pmcid}")
    xml = (data or b"").decode("utf-8", errors="ignore")
    m = re.search(r"<body[^>]*>(.*)</body>", xml, re.DOTALL)
    if not m:
        return None
    body = re.sub(r"<(xref|table-wrap|fig|disp-formula)\b.*?</\1>", " ", m.group(1), flags=re.DOTALL)
    body = re.sub(r"</(p|title|sec)>", "\n", body)
    text = clean_text(html.unescape(re.sub(r"<[^>]+>", " ", body)))
    return text if len(text) >= MIN_CHARS else None


def _openalex_work(paper: dict) -> dict:
    doi = (paper.get("doi") or "").lower()
    oa_id = paper.get("openalex_id") or (f"https://doi.org/{doi}" if doi else None)
    if not oa_id:
        return {}
    key = {"api_key": os.getenv("OPENALEX_API_KEY")} if os.getenv("OPENALEX_API_KEY") else {}
    # singleton lookups are free
    return get_json(f"{OPENALEX}/{oa_id}", {"select": "ids,best_oa_location,locations", **key}) or {}


def candidate_urls(paper: dict, work: Optional[dict] = None) -> list[str]:
    urls: list[str] = []
    if paper.get("open_access_url"):
        urls.append(paper["open_access_url"])
    doi = (paper.get("doi") or "").lower()
    # OpenAlex knows every open-access copy of a work
    w = work if work is not None else _openalex_work(paper)
    for loc in [w.get("best_oa_location")] + list(w.get("locations") or []):
        if loc and loc.get("pdf_url"):
            urls.append(loc["pdf_url"])
    m = re.match(r"10\.48550/arxiv\.(.+)", doi)
    if m:
        urls.append(f"https://arxiv.org/pdf/{m.group(1)}")
    email = os.getenv("CONTACT_EMAIL")
    if doi and email:  # Unpaywall requires a contact email
        up = get_json(f"https://api.unpaywall.org/v2/{doi}", {"email": email})
        loc = (up or {}).get("best_oa_location") or {}
        urls += [u for u in (loc.get("url_for_pdf"), loc.get("url")) if u]
    seen: set[str] = set()
    return [u for u in urls if not (u in seen or seen.add(u))]


# --------------------------------------------------------------------------- #
# Main entry point
# --------------------------------------------------------------------------- #
def _cache_key(paper: dict) -> Optional[str]:
    ident = (paper.get("doi") or "").lower() or paper.get("open_access_url") or paper.get("openalex_id")
    return f"fulltext:{ident}" if ident else None


def fetch_full_text(paper: dict) -> Optional[str]:
    """Full text of an open-access paper (references stripped, <= MAX_CHARS), or None. Never raises."""
    try:
        key = _cache_key(paper or {})
        if not key:
            return None
        hit = cache_get(key)
        if hit is not None:
            if hit.get("text"):
                return hit["text"]
            if time.time() - hit.get("failed_at", 0) < FAILURE_TTL:
                return None
        work = _openalex_work(paper)
        for url in candidate_urls(paper, work):
            text = _pdf_from_url(url)
            if text:
                cache_set(key, {"text": text, "url": url})
                return text
        pmcid = re.search(r"(\d+)/?$", (work.get("ids") or {}).get("pmcid") or "")
        text = pmc_text(pmcid.group(1)) if pmcid else None
        if text:
            cache_set(key, {"text": text, "url": f"pmc:{pmcid.group(1)}"})
            return text
        cache_set(key, {"text": "", "failed_at": time.time()})
    except Exception as e:  # never break the pipeline
        print(f"[fulltext] failed for {paper.get('doi') or paper.get('title')}: {e}")
    return None
