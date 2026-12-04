/**
 * Data contracts matching Section 5 of the team work distribution document.
 * Do not change field names or enum values without coordinating with Helya & Yanfei.
 */

export type VerdictLabel =
  | "SUPPORTS"
  | "CONTRADICTS"
  | "OVERSTATES"
  | "NOT_MENTIONED"
  | "CANT_TELL";

export type JudgeMode = "llm" | "nli" | "both";
export type JudgeSource = "llm" | "nli";
export type FixStatus = "found" | "none_found" | "skipped";

/** Section 5.1: Output of step 1 (extract) */
export interface CitedSentence {
  sentence_id: string;
  sentence: string;
  citation_marker: string;
  reference_raw: string | null;
  paragraph_index: number;
}

/** Paper metadata reused across PaperMatch (5.2) and FixSuggestion (5.5) */
export interface Paper {
  title: string;
  authors: string[];
  year: number | null;
  doi: string | null;
  openalex_id: string | null;
  venue: string | null;
  abstract: string | null;
  open_access_url: string | null;
  full_text_available: boolean;
}

/** Section 5.2: Output of step 2 (lookup) */
export interface PaperMatch {
  reference_raw: string | null;
  matched: boolean;
  match_confidence: number;
  paper: Paper | null;
  problems: string[];
}

/** Section 5.3: Output of step 3 (retrieve) */
export interface EvidenceItem {
  text: string;
  score: number;
  source: "abstract" | "full_text";
}

export interface EvidenceSet {
  sentence_id: string;
  evidence: EvidenceItem[];
}

/** Section 5.4: Output of step 4 (judge) */
export interface Verdict {
  sentence_id: string;
  label: VerdictLabel;
  confidence: number;
  evidence_quote: string | null;
  explanation: string;
  reworded_sentence: string | null;
  judge: JudgeSource;
}

/** Section 5.5: Output of step 5 (fix) */
export interface AlternativeSource {
  paper: Paper;
  evidence_quote: string;
  label: "SUPPORTS";
  confidence: number;
  note?: string | null;
}

export interface FixSuggestion {
  sentence_id: string;
  status: FixStatus;
  search_query: string | null;
  alternative_sources: AlternativeSource[];
}

/** Section 5.6: Full API response (POST /check) */
export interface CheckSummary {
  total: number;
  SUPPORTS: number;
  CONTRADICTS: number;
  OVERSTATES: number;
  NOT_MENTIONED: number;
  CANT_TELL: number;
  fixes_found: number;
}

export interface CheckResultItem {
  cited_sentence: CitedSentence;
  paper_match: PaperMatch;
  evidence: EvidenceSet;
  verdict: Verdict;
  /** Optional secondary verdict when judge === "both" (Compare Mode) */
  verdict_nli?: Verdict | null;
  /** Null when find_fixes=false and the citation is flagged (load via POST /fix) */
  fix: FixSuggestion | null;
}

export interface CheckResponse {
  document_id: string;
  summary: CheckSummary;
  results: CheckResultItem[];
}

export interface CheckRequest {
  text: string;
  judge: JudgeMode;
  find_fixes: boolean;
}

/** Phase 2 Section 5.3: Mascot Chat Endpoint (POST /chat) */
export type ChatMode = "local" | "llm";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatAlternativeSource {
  title: string;
  year: number | null;
  evidence_quote: string;
}

export interface ChatContext {
  sentence: string;
  citation_marker: string;
  verdict_label: VerdictLabel;
  explanation: string;
  paper_title: string | null;
  paper_authors: string[];
  paper_year: number | null;
  evidence_quotes: string[];
  abstract: string | null;
  alternative_sources: ChatAlternativeSource[];
}

export interface ChatRequest {
  question: string;
  context: ChatContext | null;
  history: ChatMessage[];
  mode: ChatMode;
}

export interface ChatResponse {
  answer: string;
  model_used: "local_lora" | "llm" | "fallback";
  grounded: boolean;
}
