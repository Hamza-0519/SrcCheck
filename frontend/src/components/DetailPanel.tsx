import { useState, useEffect } from "react";
import {
  AlertTriangle,
  BookMarked,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  FileCheck2,
  FileLock2,
  Lightbulb,
  Lock,
  MessageCircle,
  Quote,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import type { CheckResultItem, JudgeMode, Paper } from "../types/api";
import type { AppliedFix } from "../utils/applyFixes";
import type {
  FeedbackTargetType,
  FeedbackVote,
} from "../utils/feedbackStore";
import type { ReferenceStyle } from "../utils/formatReference";
import { isFlaggedResult, VERDICT_META } from "../utils/verdictMeta";
import { CompareVerdictView } from "./CompareVerdictView";
import { FixItPanel } from "./FixItPanel";

interface DetailPanelProps {
  item: CheckResultItem | null;
  judgeMode: JudgeMode;
  currentIndex: number;
  totalCount: number;
  onPrev: () => void;
  onNext: () => void;
  fixingId: string | null;
  fixError: string | null;
  onRequestFix: (sentenceId: string) => void;
  appliedFix: AppliedFix | null;
  onApplyReword: (item: CheckResultItem) => void;
  onApplySource: (
    item: CheckResultItem,
    paper: Paper,
    refStyle: ReferenceStyle,
    ieeeIndex: number
  ) => void;
  onUndoFix: (sentenceId: string) => void;
  onAskCito: (item: CheckResultItem) => void;
  getVote: (targetKey: string) => "up" | "down" | null;
  onFeedback: (
    targetType: FeedbackTargetType,
    targetKey: string,
    targetLabel: string,
    vote: FeedbackVote
  ) => void;
}

const PROBLEM_LABELS: Record<string, string> = {
  year_mismatch: "Publication year in your reference does not match the database record.",
  author_mismatch: "Author name in your reference differs from the matched paper.",
  not_found: "We couldn't find this paper in OpenAlex, Semantic Scholar, or Crossref.",
};

function formatProblem(code: string): string {
  return PROBLEM_LABELS[code] ?? code.replace(/_/g, " ");
}

function highlightCitationMarker(sentence: string, marker: string) {
  if (!marker) return sentence;
  const idx = sentence.indexOf(marker);
  if (idx === -1) return sentence;

  return (
    <>
      {sentence.slice(0, idx)}
      <span className="rounded bg-stone-200/80 px-1.5 py-0.5 font-sans text-[13px] font-medium text-[#171614]">
        {marker}
      </span>
      {sentence.slice(idx + marker.length)}
    </>
  );
}

export function DetailPanel({
  item,
  judgeMode,
  currentIndex,
  totalCount,
  onPrev,
  onNext,
  fixingId,
  fixError,
  onRequestFix,
  appliedFix,
  onApplyReword,
  onApplySource,
  onUndoFix,
  onAskCito,
  getVote,
  onFeedback,
}: DetailPanelProps) {
  const [showAllEvidence, setShowAllEvidence] = useState(false);

  // Reset expanded evidence drawer whenever user switches citation
  useEffect(() => {
    setShowAllEvidence(false);
  }, [item?.cited_sentence.sentence_id]);

  if (!item) {
    return (
      <aside className="paper-card rounded-xl p-8 text-center lg:sticky lg:top-20">
        <BookMarked className="mx-auto h-6 w-6 text-stone-400" />
        <p className="mt-3 font-serif text-base font-medium text-[#171614]">
          Select a citation to inspect
        </p>
        <p className="mt-1 text-xs text-stone-500">
          Click any highlighted sentence in the manuscript to read the matched paper,
          quoted evidence, and coaching notes.
        </p>
      </aside>
    );
  }

  const meta = VERDICT_META[item.verdict.label];
  const confidencePct = Math.round((item.verdict.confidence ?? 0) * 100);
  const matchConfidencePct = Math.round(
    (item.paper_match.match_confidence ?? 0) * 100
  );
  const paper = item.paper_match.paper;
  const evidenceItems = item.evidence.evidence ?? [];
  const quoteText = item.verdict.evidence_quote?.trim() ?? "";
  const matchedEvidence =
    (quoteText
      ? evidenceItems.find((e) => e.text.trim() === quoteText)
      : undefined) ?? evidenceItems[0];
  const extraEvidence = quoteText
    ? evidenceItems.filter((e) => e.text.trim() !== quoteText)
    : evidenceItems.slice(1);
  const flagged = isFlaggedResult(item);

  const paperUrl = paper?.open_access_url
    ? paper.open_access_url
    : paper?.doi
      ? `https://doi.org/${paper.doi}`
      : paper?.openalex_id
        ? `https://openalex.org/${paper.openalex_id}`
        : null;

  return (
    <aside className="paper-card rounded-xl overflow-hidden lg:sticky lg:top-20">
      {/* Top Stepper Bar */}
      <div className="flex items-center justify-between border-b border-stone-200/80 bg-[#FAF9F6]/90 px-5 py-3">
        <span className="font-mono text-[11px] font-medium text-stone-500">
          CITATION {currentIndex + 1} OF {totalCount}
        </span>
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={onPrev}
            disabled={currentIndex <= 0}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-stone-200 bg-white text-stone-600 transition hover:bg-stone-100 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
            aria-label="Previous citation"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={currentIndex >= totalCount - 1}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-stone-200 bg-white text-stone-600 transition hover:bg-stone-100 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
            aria-label="Next citation"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* Verdict Header (Single Judge vs Side-by-Side Compare Mode) */}
        {judgeMode === "both" && item.verdict_nli ? (
          <CompareVerdictView
            llmVerdict={item.verdict}
            nliVerdict={item.verdict_nli}
          />
        ) : (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${meta.badgeBg} ${meta.badgeText} ${meta.badgeBorder}`}
              >
                <span className={`h-2 w-2 rounded-full ${meta.dotColor}`} />
                {meta.shortTitle}
              </span>

              {item.verdict.judge === "nli" ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50/80 px-2 py-0.5 text-[10px] font-medium text-emerald-900">
                  <Lock className="h-2.5 w-2.5 text-emerald-700" />
                  CiteCheck AI · Local
                </span>
              ) : (
                <span className="rounded-full border border-stone-200 bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-stone-600">
                  Gemini · Cloud
                </span>
              )}
            </div>

            <p className="text-xs text-stone-500">{meta.description}</p>

            {/* Confidence Meter */}
            <div className="flex items-center gap-2.5 pt-0.5">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-stone-100">
                <div
                  style={{ width: `${confidencePct}%` }}
                  className={`h-full rounded-full ${meta.barColor} transition-all duration-300`}
                />
              </div>
              <span className="font-mono text-[11px] font-medium text-stone-500">
                {confidencePct}% conf.
              </span>
            </div>
          </div>
        )}

        {/* Student's Claim */}
        <div className="space-y-1.5">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
            Your sentence
          </h4>
          <p className="rounded-lg border border-stone-200/80 bg-[#FAF9F6] px-3.5 py-3 font-serif text-[15px] leading-relaxed text-[#171614]">
            {highlightCitationMarker(
              item.cited_sentence.sentence,
              item.cited_sentence.citation_marker
            )}
          </p>
        </div>

        {/* Coaching Explanation + Inline Ask Cito + Verdict 👍/👎 Feedback */}
        <div className="rounded-lg border border-stone-200/90 bg-white p-3.5 shadow-2xs space-y-3">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                <Lightbulb className="h-3.5 w-3.5 text-amber-600" />
                Why this verdict
              </div>
              <button
                type="button"
                onClick={() => onAskCito(item)}
                className="inline-flex items-center gap-1 rounded-full border border-amber-200/90 bg-amber-50/80 px-2.5 py-0.5 text-[11px] font-medium text-amber-950 transition hover:border-amber-400 hover:bg-amber-100/80 cursor-pointer"
                title="Open Cito to discuss this citation"
              >
                <MessageCircle className="h-3 w-3 text-amber-700" />
                Ask Cito
              </button>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-stone-700">
              {item.verdict.explanation}
            </p>
          </div>

          {(() => {
            const verdictKey = `verdict:${item.cited_sentence.sentence_id}`;
            const verdictVote = getVote(verdictKey);
            return (
              <div className="flex items-center justify-between border-t border-stone-100 pt-2.5 text-[11px] text-stone-500">
                <span>Was this verdict accurate?</span>
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onFeedback(
                        "verdict",
                        verdictKey,
                        `${meta.shortTitle} (${item.cited_sentence.citation_marker})`,
                        "up"
                      )
                    }
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                      verdictVote === "up"
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-stone-200 bg-[#FAF9F6] text-stone-600 hover:border-emerald-400 hover:text-emerald-700"
                    }`}
                    aria-label="Thumbs up on verdict"
                  >
                    <ThumbsUp className="h-3 w-3" />
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onFeedback(
                        "verdict",
                        verdictKey,
                        `${meta.shortTitle} (${item.cited_sentence.citation_marker})`,
                        "down"
                      )
                    }
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                      verdictVote === "down"
                        ? "border-red-600 bg-red-600 text-white"
                        : "border-stone-200 bg-[#FAF9F6] text-stone-600 hover:border-red-400 hover:text-red-700"
                    }`}
                    aria-label="Thumbs down on verdict"
                  >
                    <ThumbsDown className="h-3 w-3" />
                    No
                  </button>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Quoted Evidence from the Paper */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              <Quote className="h-3.5 w-3.5" />
              Quoted evidence
            </h4>
            {matchedEvidence && (
              <div className="inline-flex items-center gap-1.5">
                {matchedEvidence.source === "full_text" ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-800">
                    <FileCheck2 className="h-2.5 w-2.5" />
                    Full-text PDF
                  </span>
                ) : (
                  <span className="rounded-full border border-stone-200 bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-stone-600">
                    Abstract
                  </span>
                )}
                <span className="font-mono text-[10px] text-stone-400">
                  {Math.round(matchedEvidence.score * 100)}% match
                </span>
              </div>
            )}
          </div>

          {item.verdict.evidence_quote ? (
            <blockquote
              className={`rounded-r-lg border-l-[3px] ${meta.highlightBorder} bg-[#FAF9F6] px-3.5 py-3 font-serif text-[14.5px] italic leading-relaxed text-[#171614]`}
            >
              “{item.verdict.evidence_quote}”
            </blockquote>
          ) : (
            <p className="rounded-lg border border-dashed border-stone-200 px-3.5 py-3 text-xs text-stone-500">
              No relevant passage could be extracted from this source.
            </p>
          )}

          {extraEvidence.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowAllEvidence((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 hover:text-[#171614] cursor-pointer"
              >
                {showAllEvidence ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" />
                    Hide additional passages
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" />
                    Show {extraEvidence.length} more retrieved{" "}
                    {extraEvidence.length === 1 ? "sentence" : "sentences"}
                  </>
                )}
              </button>

              {showAllEvidence && (
                <ul className="mt-2 space-y-2">
                  {extraEvidence.map((ev, idx) => (
                    <li
                      key={`ev-${idx}`}
                      className="rounded-lg border border-stone-200/80 bg-stone-50/70 px-3 py-2.5 text-xs leading-relaxed text-stone-700"
                    >
                      <p className="font-serif italic text-[13.5px] text-[#171614]">
                        “{ev.text}”
                      </p>
                      <p className="mt-1 font-mono text-[10px] text-stone-400">
                        {ev.source === "full_text" ? "Full text" : "Abstract"} ·{" "}
                        {Math.round(ev.score * 100)}% relevance
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Matched Paper Metadata + Problems Warning */}
        <div className="space-y-2.5 border-t border-stone-200/80 pt-4">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
            Matched source
          </h4>

          {item.paper_match.problems.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/90 px-3 py-2.5 text-xs text-amber-950 space-y-1">
              {item.paper_match.problems.map((prob) => (
                <div key={prob} className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>{formatProblem(prob)}</span>
                </div>
              ))}
            </div>
          )}

          {item.paper_match.matched && paper ? (
            <div className="rounded-lg border border-stone-200/90 bg-[#FAF9F6]/70 p-3.5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <p className="font-serif text-[15px] font-medium leading-snug text-[#171614]">
                  {paper.title}
                </p>
                {paperUrl && (
                  <a
                    href={paperUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 rounded-md border border-stone-200 bg-white p-1.5 text-stone-600 hover:border-stone-300 hover:text-[#171614]"
                    title="Open paper source"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              <p className="text-xs text-stone-600">
                {paper.authors.length > 0 ? paper.authors.join(", ") : "Unknown authors"}
                {paper.year ? ` · ${paper.year}` : ""}
                {paper.venue ? ` · ${paper.venue}` : ""}
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="rounded-md bg-white border border-stone-200 px-2 py-0.5 font-mono text-[10px] text-stone-600">
                  {matchConfidencePct}% ref match
                </span>

                {paper.full_text_available ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-medium text-emerald-800">
                    <FileCheck2 className="h-3 w-3" />
                    Full text checked
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md bg-stone-100 border border-stone-200 px-2 py-0.5 text-[10px] font-medium text-stone-600">
                    <FileLock2 className="h-3 w-3" />
                    Abstract only
                  </span>
                )}

                {paper.doi && (
                  <a
                    href={`https://doi.org/${paper.doi}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-[10px] text-stone-500 underline underline-offset-2 hover:text-[#171614]"
                  >
                    DOI: {paper.doi}
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-red-200 bg-red-50/70 p-3.5 text-xs text-red-900 space-y-1">
              <p className="font-medium">Source not found in scholarly databases</p>
              {item.cited_sentence.reference_raw && (
                <p className="text-red-800/80">{item.cited_sentence.reference_raw}</p>
              )}
            </div>
          )}
        </div>

        {/* Fix It For Me (Headline Feature) */}
        {flagged && (
          <FixItPanel
            item={item}
            fixing={fixingId === item.cited_sentence.sentence_id}
            fixError={fixError}
            onRequestFix={onRequestFix}
            appliedFix={appliedFix}
            onApplyReword={onApplyReword}
            onApplySource={onApplySource}
            onUndoFix={onUndoFix}
            getVote={getVote}
            onFeedback={onFeedback}
          />
        )}
      </div>
    </aside>
  );
}
