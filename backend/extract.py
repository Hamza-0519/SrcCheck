"""Step 1: find cited sentences and link them to the reference list. Owner: Helya.

Main entry points:
    extract_cited_sentences(text) -> list[CitedSentence]
    read_upload(file_bytes, filename) -> str
"""
from __future__ import annotations

import io
import re
import unicodedata
from dataclasses import dataclass, field
from typing import Optional

from rapidfuzz import fuzz

from backend.schemas import CitedSentence

# --------------------------------------------------------------------------- #
# Regexes
# --------------------------------------------------------------------------- #
REF_HEADING_RE = re.compile(
    r"^\s*(references|reference list|bibliography|works cited|sources)\s*:?\s*$",
    re.IGNORECASE | re.MULTILINE,
)
INLINE_REF_HEADING_RE = re.compile(
    r"^\s*references?(?:\s*\([^)\n]{1,25}\)|\s+in\s+[A-Za-z0-9\s\-]{1,25}format)?\s*:\s*$",
    re.IGNORECASE,
)
_NEXT_SECTION_RE = re.compile(
    r"^\s*(?:variable|type of missingness|selected treatment|potential reason|supporting evidence|ai acknowledgement)\b",
    re.IGNORECASE,
)

NAME = r"(?:(?:van|von|de|der|da|di|le|la)\s+)?[A-Z][A-Za-zÀ-ÿ'’\-]+(?:\s(?:van|von|de|der|da|di|le|la)\s[A-Z][A-Za-zÀ-ÿ'’\-]+)?"
AUTHORS = rf"{NAME}(?:\s*(?:,\s*{NAME})*\s*,?\s*(?:&|and)\s+{NAME})?(?:\s+et\s+al\.?)?"
YEAR = r"(?:19|20)\d{2}[a-z]?|n\.d\."

# Inside a parenthesis: "Lee, 2021", "Lee & Tan, 2021", "Lee et al., 2021", "e.g., Lee 2021"
PAREN_PART_RE = re.compile(rf"(?P<authors>{AUTHORS}),?\s+(?P<years>(?:{YEAR})(?:\s*,\s*(?:{YEAR}))*)")
PAREN_RE = re.compile(r"\(([^()]*?(?:19|20)\d{2}[^()]*?)\)")
# Narrative: "Lee (2021)", "Lee and Tan (2021)", "Lee et al. (2021)"
NARRATIVE_RE = re.compile(rf"(?P<authors>{AUTHORS})\s+\((?P<years>(?:{YEAR})(?:\s*,\s*(?:{YEAR}))*)(?:,\s*p+\.\s*[\d\-–]+)?\)")
# Numeric / IEEE: [3], [1, 4], [2–5], [2-5]
NUMERIC_RE = re.compile(r"\[(\d+(?:\s*[-–,]\s*\d+)*)\]")

MIN_PDF_CHARS_PER_PAGE = 400  # below this on average, treat the PDF as scanned

ABBREVIATIONS = ["et al.", "e.g.", "i.e.", "etc.", "vs.", "cf.", "Dr.", "Prof.", "approx.", "Fig.", "No.", "p.", "pp."]
DOT = "<DOT>"

# A reference entry usually starts like "Lee, J.", "[1]", "1.", or "World Health Organization. (2020)"
ENTRY_START_RE = re.compile(
    r"^\s*(\[\d+\]|\d+[.)]\s|"
    r"[A-Z][A-Za-zÀ-ÿ'’\-]+(?:\s[A-Z][A-Za-zÀ-ÿ'’\-]+)?,\s*[A-Z]\.|"
    r"[A-Z][^.]{0,100}\.\s*\((?:19|20)\d{2})"
)


# --------------------------------------------------------------------------- #
# Small helpers
# --------------------------------------------------------------------------- #
def normalise_name(name: str) -> str:
    """'Müller' -> 'muller'. Used for fuzzy surname matching."""
    name = unicodedata.normalize("NFKD", name)
    name = "".join(c for c in name if not unicodedata.combining(c))
    return re.sub(r"[^a-z]", "", name.lower())


def _extract_inline_reference_blocks(text: str) -> tuple[str, str]:
    """Handle reports with per-section 'Reference (APA):' / 'Reference in APA format:' blocks."""
    body_lines: list[str] = []
    ref_blocks: list[str] = []
    lines = text.splitlines()
    i = 0
    while i < len(lines):
        if INLINE_REF_HEADING_RE.match(lines[i]):
            i += 1
            block: list[str] = []
            while i < len(lines):
                ln = lines[i].strip()
                if not ln or INLINE_REF_HEADING_RE.match(lines[i]) or _NEXT_SECTION_RE.match(ln):
                    break
                block.append(ln)
                i += 1
            if block:
                ref_blocks.append("\n".join(block))
            continue
        body_lines.append(lines[i])
        i += 1
    return "\n".join(body_lines), "\n\n".join(ref_blocks)


def split_body_and_references(text: str) -> tuple[str, str]:
    """Split at the LAST 'References'-style heading, or collect inline 'Reference (APA):' blocks."""
    matches = list(REF_HEADING_RE.finditer(text))
    if matches:
        m = matches[-1]
        return text[: m.start()], text[m.end():]
    if any(INLINE_REF_HEADING_RE.match(ln) for ln in text.splitlines()):
        return _extract_inline_reference_blocks(text)
    return text, ""


def split_paragraphs(body: str) -> list[str]:
    """Blank lines separate paragraphs; single newlines inside a paragraph become spaces."""
    paras = re.split(r"\n\s*\n", body.strip())
    return [re.sub(r"\s*\n\s*", " ", p).strip() for p in paras if p.strip()]


def split_sentences(paragraph: str) -> list[str]:
    """Regex sentence splitter that does not break on 'et al.', 'e.g.' etc."""
    protected = paragraph
    for abbr in ABBREVIATIONS:
        # Whole words only: "p." must not match the end of "group." or "relationship."
        protected = re.sub(rf"(?<![A-Za-z]){re.escape(abbr)}", abbr.replace(".", DOT), protected)
    parts = re.split(r"(?<=[.!?])\s+(?=[A-Z\"“(\[])", protected)
    return [p.replace(DOT, ".").strip() for p in parts if p.strip()]


def expand_numbers(spec: str) -> list[int]:
    """'1, 4' -> [1, 4];  '2–5' -> [2, 3, 4, 5]."""
    nums: list[int] = []
    for chunk in re.split(r"\s*,\s*", spec):
        if re.search(r"[-–]", chunk):
            a, b = re.split(r"\s*[-–]\s*", chunk)
            nums.extend(range(int(a), int(b) + 1))
        elif chunk.strip():
            nums.append(int(chunk))
    return nums


def first_surname(authors_text: str) -> str:
    return re.split(r"\s*,|\s+(?:&|and)\s+|\s+et\s+al", authors_text.strip())[0].strip()


# --------------------------------------------------------------------------- #
# Reference list
# --------------------------------------------------------------------------- #
@dataclass
class RefEntry:
    raw: str
    number: Optional[int] = None
    surnames: list[str] = field(default_factory=list)
    year: Optional[str] = None


def _entry_complete(entry: str) -> bool:
    """Has a year and isn't mid-author-list (ending in ',', '&' or 'and'), so a wrapped
    author line such as 'Tan, K., & Wong, M. (2021)...' isn't mistaken for a new entry."""
    has_year = re.search(r"\b(?:19|20)\d{2}|n\.d\.", entry)
    return bool(has_year and not re.search(r"(?:,|&|\band)\s*$", entry))


def split_reference_entries(ref_text: str) -> list[str]:
    """Split a reference list into entries.

    Works line by line: a line that looks like the start of an entry ("Lee, J.", "[1]", ...)
    starts a new one, other lines are wrapped continuations. Blank lines also start a new entry
    (typed lists / .docx), EXCEPT when the next line is clearly a continuation (lowercase, digit,
    DOI/URL): in a PDF, blank lines mark page breaks, which can fall in the middle of an entry.
    """
    entries: list[str] = []
    for block in re.split(r"\n\s*\n", ref_text.strip()):
        lines = [ln.strip() for ln in block.splitlines() if ln.strip()]
        for i, line in enumerate(lines):
            continuation = bool(re.match(r"[a-z0-9]|https?://|doi", line))
            starts_entry = ENTRY_START_RE.match(line) and (not entries or _entry_complete(entries[-1]))
            if not entries or starts_entry or (i == 0 and not continuation):
                entries.append(line)
            else:
                entries[-1] += " " + line
    return entries


def parse_reference_entry(raw: str) -> RefEntry:
    entry = RefEntry(raw=raw)
    m = re.match(r"^\s*\[(\d+)\]|^\s*(\d+)[.)]\s", raw)
    if m:
        entry.number = int(m.group(1) or m.group(2))
    ym = re.search(r"\(((?:19|20)\d{2}[a-z]?|n\.d\.)", raw) or re.search(r"\b((?:19|20)\d{2})\b", raw)
    if ym:
        entry.year = ym.group(1)
    if entry.number is None:
        # APA: "Lee, J., Tan, K., & Wong, M. (2021)" -> surnames before initials
        head = raw.split("(")[0]
        entry.surnames = re.findall(r"([A-Z][A-Za-zÀ-ÿ'’\-]+(?:\s[A-Z][A-Za-zÀ-ÿ'’\-]+)?),\s*[A-Z]\.", head)
        if not entry.surnames:  # organisation author: "World Health Organization. (2020)"
            entry.surnames = [head.split(".")[0].strip()]
    else:
        # IEEE: "[1] J. Lee, K. Tan, and M. Wong, “Title,” ..."
        head = re.split(r"[“\"]", raw)[0]
        entry.surnames = re.findall(r"(?:[A-Z]\.\s*-?)+\s*([A-Z][A-Za-zÀ-ÿ'’\-]+)", head)
    return entry


# --------------------------------------------------------------------------- #
# Citation markers
# --------------------------------------------------------------------------- #
@dataclass
class Marker:
    marker: str
    start: int
    surname: Optional[str] = None
    year: Optional[str] = None
    number: Optional[int] = None


def find_markers(sentence: str) -> list[Marker]:
    markers: list[Marker] = []
    taken: list[tuple[int, int]] = []

    # Narrative first: "Lee et al. (2021)"
    for m in NARRATIVE_RE.finditer(sentence):
        for year in re.split(r"\s*,\s*", m.group("years")):
            markers.append(Marker(m.group(0), m.start(), first_surname(m.group("authors")), year))
        taken.append(m.span())

    # Parenthetical: "(Lee, 2021; Tan & Wong, 2019)"
    for pm in PAREN_RE.finditer(sentence):
        if any(a <= pm.start() < b for a, b in taken):
            continue
        for part in pm.group(1).split(";"):
            part = re.sub(r"^\s*(?:e\.g\.,?|see also|see|cf\.)\s*", "", part.strip(), flags=re.I)
            for m in PAREN_PART_RE.finditer(part):
                for year in re.split(r"\s*,\s*", m.group("years")):
                    markers.append(Marker(f"({m.group(0).strip()})", pm.start(), first_surname(m.group("authors")), year))

    # Numeric: "[1, 4]"
    for nm in NUMERIC_RE.finditer(sentence):
        for n in expand_numbers(nm.group(1)):
            markers.append(Marker(f"[{n}]", nm.start(), number=n))

    markers.sort(key=lambda mk: mk.start)
    return markers


def link_marker(marker: Marker, refs: list[RefEntry]) -> Optional[str]:
    """Return the raw reference entry for this marker, or None."""
    if marker.number is not None:
        for r in refs:
            if r.number == marker.number:
                return r.raw
        return None

    target = normalise_name(marker.surname or "")
    if not target:
        return None

    def surname_score(r: RefEntry) -> float:
        if not r.surnames:
            return 0
        return fuzz.ratio(target, normalise_name(r.surnames[0]))

    def year_ok(r: RefEntry) -> bool:
        if not r.year or not marker.year:
            return False
        if r.year == marker.year:
            return True
        # "2021" in text vs "2021a" in list (or the other way round)
        return r.year[:4] == marker.year[:4] and (len(r.year) == 4 or len(marker.year) == 4)

    same_year = [(surname_score(r), r) for r in refs if year_ok(r)]
    same_year.sort(key=lambda x: x[0], reverse=True)
    if same_year and same_year[0][0] >= 80:          # allows small typos: "Lea" vs "Lee"
        return same_year[0][1].raw

    # Year typo? Accept only a near-exact surname that is unique in the list
    any_year = [r for r in refs if surname_score(r) >= 95]
    if len(any_year) == 1:
        return any_year[0].raw

    # Group author cited by acronym: "(WHO, 2021)" -> "World Health Organization. (2021)..."
    acronym = (marker.surname or "").strip()
    if re.fullmatch(r"[A-Z]{2,8}", acronym):
        same = [r for r in refs if year_ok(r) and r.surnames and _initials(r.surnames[0]) == acronym]
        if len(same) == 1:
            return same[0].raw
    return None


def _initials(org_name: str) -> str:
    """'World Health Organization' -> 'WHO'; 'American Psychological Association' -> 'APA'."""
    small = {"of", "and", "for", "the", "on", "in", "&"}
    return "".join(w[0].upper() for w in re.split(r"[\s\-]+", org_name) if w and w.lower() not in small)


# --------------------------------------------------------------------------- #
# Main function
# --------------------------------------------------------------------------- #
def extract_cited_sentences(text: str) -> list[CitedSentence]:
    body, ref_text = split_body_and_references(text)
    refs = [parse_reference_entry(e) for e in split_reference_entries(ref_text)]

    results: list[CitedSentence] = []
    sentence_counter = 0
    for p_idx, paragraph in enumerate(split_paragraphs(body)):
        for sentence in split_sentences(paragraph):
            sentence_counter += 1
            markers = find_markers(sentence)
            if not markers:
                continue
            base_id = f"s{sentence_counter}"
            for i, mk in enumerate(markers):
                sid = base_id if len(markers) == 1 else f"{base_id}{chr(ord('a') + i)}"
                results.append(
                    CitedSentence(
                        sentence_id=sid,
                        sentence=sentence,
                        citation_marker=mk.marker,
                        reference_raw=link_marker(mk, refs),
                        paragraph_index=p_idx,
                    )
                )
    return results


def strip_citations(sentence: str) -> str:
    """Remove citation markers from a sentence (used by retrieve + fix)."""
    s = NUMERIC_RE.sub("", sentence)
    s = PAREN_RE.sub("", s)
    s = NARRATIVE_RE.sub(lambda m: m.group("authors"), s)
    return re.sub(r"\s+([.,;])", r"\1", re.sub(r"\s{2,}", " ", s)).strip()


# --------------------------------------------------------------------------- #
# Uploads
# --------------------------------------------------------------------------- #
def read_upload(file_bytes: bytes, filename: str) -> str:
    name = filename.lower()
    if name.endswith(".pdf"):
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(file_bytes))
        text = "\n\n".join((page.extract_text() or "") for page in reader.pages)
        # A real text page has ~1500+ chars. Far less means the page is an image (scanned PDF)
        # and we'd only get stray labels/page numbers: say so instead of finding 0 citations.
        if reader.pages and len(text.strip()) < MIN_PDF_CHARS_PER_PAGE * len(reader.pages):
            raise ValueError(
                "This PDF has almost no selectable text: it looks scanned. "
                "Please upload the original .docx or a text-based PDF."
            )
        return text
    if name.endswith(".docx"):
        import docx

        document = docx.Document(io.BytesIO(file_bytes))
        return "\n\n".join(p.text for p in document.paragraphs if p.text.strip())
    if name.endswith((".txt", ".md")):
        return file_bytes.decode("utf-8", errors="replace")
    raise ValueError(f"Unsupported file type: {filename} (use .pdf, .docx or .txt)")
