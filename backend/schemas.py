"""Shared data contracts (team doc Section 5). Owner: Helya.

Every pipeline step reads/writes these models. Do NOT change field names or
types without telling the whole team (Helya + Yanfei agree, then announce).
"""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

Label = Literal["SUPPORTS", "CONTRADICTS", "OVERSTATES", "NOT_MENTIONED", "CANT_TELL"]
LABELS: list[str] = ["SUPPORTS", "CONTRADICTS", "OVERSTATES", "NOT_MENTIONED", "CANT_TELL"]
FLAG_LABELS = {"CONTRADICTS", "OVERSTATES", "NOT_MENTIONED"}


# 5.1 -------------------------------------------------------------------------
class CitedSentence(BaseModel):
    sentence_id: str                       # "s3", or "s3a"/"s3b" for several citations
    sentence: str
    citation_marker: str                   # "(Lee, 2021)", "Lee (2021)", "[3]"
    reference_raw: Optional[str] = None    # matching reference-list entry, or None
    paragraph_index: int


# 5.2 -------------------------------------------------------------------------
class Paper(BaseModel):
    title: str
    authors: list[str] = Field(default_factory=list)
    year: Optional[int] = None
    doi: Optional[str] = None              # bare DOI, e.g. "10.1000/xyz123"
    openalex_id: Optional[str] = None      # e.g. "W123456789"
    venue: Optional[str] = None
    abstract: Optional[str] = None
    open_access_url: Optional[str] = None
    full_text_available: bool = False


class PaperMatch(BaseModel):
    reference_raw: Optional[str] = None
    matched: bool
    match_confidence: float = 0.0
    paper: Optional[Paper] = None
    problems: list[str] = Field(default_factory=list)  # "year_mismatch", "author_mismatch", "not_found", ...


# 5.3 -------------------------------------------------------------------------
class Evidence(BaseModel):
    text: str
    score: float
    source: Literal["abstract", "full_text"]


class EvidenceSet(BaseModel):
    sentence_id: str
    evidence: list[Evidence] = Field(default_factory=list)  # top 3, highest score first


# 5.4 -------------------------------------------------------------------------
class Verdict(BaseModel):
    sentence_id: str
    label: Label
    confidence: float = Field(ge=0.0, le=1.0)
    evidence_quote: Optional[str] = None
    explanation: str
    reworded_sentence: Optional[str] = None  # None when SUPPORTS or CANT_TELL
    judge: Literal["llm", "nli"]


# 5.5 -------------------------------------------------------------------------
class AlternativeSource(BaseModel):
    paper: Paper
    evidence_quote: str
    label: Literal["SUPPORTS"] = "SUPPORTS"   # we only ever suggest SUPPORTS
    confidence: float = Field(ge=0.0, le=1.0)
    note: Optional[str] = None


class FixSuggestion(BaseModel):
    sentence_id: str
    status: Literal["found", "none_found", "skipped"]
    search_query: Optional[str] = None
    alternative_sources: list[AlternativeSource] = Field(default_factory=list, max_length=3)


# 5.6 -------------------------------------------------------------------------
class CheckResult(BaseModel):
    cited_sentence: CitedSentence
    paper_match: PaperMatch
    evidence: EvidenceSet
    verdict: Verdict
    # PROPOSED ADDITION (confirm with team): second verdict when judge="both" (compare mode).
    verdict_nli: Optional[Verdict] = None
    # None when find_fixes=False and the citation is flagged (frontend calls POST /fix on demand).
    fix: Optional[FixSuggestion] = None


class CheckResponse(BaseModel):
    document_id: str
    summary: dict[str, int]   # {"total", one key per label, "fixes_found"}
    results: list[CheckResult]


class CheckRequest(BaseModel):
    text: str
    judge: Literal["llm", "nli", "both"] = "llm"
    find_fixes: bool = True


class FixRequest(BaseModel):
    cited_sentence: CitedSentence
    verdict: Verdict
