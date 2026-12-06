import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BookCheck,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Info,
  Loader2,
  PenLine,
  RotateCcw,
  Search,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import type { CheckResultItem, Paper } from "../types/api";
import type { AppliedFix } from "../utils/applyFixes";
import type {
  FeedbackTargetType,
  FeedbackVote,
} from "../utils/feedbackStore";
import {
  formatPaperReference,
  type ReferenceStyle,
} from "../utils/formatReference";

interface FixItPanelProps {
  item: CheckResultItem;
  fixing: boolean;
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
  onInteract?: () => void;
  getVote: (targetKey: string) => "up" | "down" | null;
  onFeedback: (
    targetType: FeedbackTargetType,
    targetKey: string,
    targetLabel: string,
    vote: FeedbackVote
  ) => void;
}

type FixTab = "reword" | "sources";

interface DiffToken {
  text: string;
  changed: boolean;
}

/** Lightweight word-level LCS diff to spotlight exact removed/added phrasing in Reword tab. */
function computeWordDiff(
  original: string,
  reworded: string
): { origTokens: DiffToken[]; newTokens: DiffToken[] } {
  const a = original.trim().split(/\s+/).filter(Boolean);
  const b = reworded.trim().split(/\s+/).filter(Boolean);
  const m = a.length;
  const n = b.length;

  const norm = (w: string) =>
    w.toLowerCase().replace(/^[^\w]+|[^\w]+$/g, "");

  // DP table for LCS length
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );
  for (let i = m - 1; i >= 0; i--) {
    const na = norm(a[i]);
    for (let j = n - 1; j >= 0; j--) {
      if (na && na === norm(b[j])) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const origTokens: DiffToken[] = [];
  const newTokens: DiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (norm(a[i]) && norm(a[i]) === norm(b[j])) {
      origTokens.push({ text: a[i], changed: false });
      newTokens.push({ text: b[j], changed: false });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      origTokens.push({ text: a[i], changed: true });
      i++;
    } else {
      newTokens.push({ text: b[j], changed: true });
      j++;
    }
  }
  while (i < m) {
    origTokens.push({ text: a[i++], changed: true });
  }
  while (j < n) {
    newTokens.push({ text: b[j++], changed: true });
  }
  return { origTokens, newTokens };
}

export function FixItPanel({
  item,
  fixing,
  fixError,
  onRequestFix,
  appliedFix,
  onApplyReword,
  onApplySource,
  onUndoFix,
  onInteract,
  getVote,
  onFeedback,
}: FixItPanelProps) {
  const hasReword = Boolean(item.verdict.reworded_sentence);
  const sources = item.fix?.alternative_sources ?? [];
  const hasSources = item.fix?.status === "found" && sources.length > 0;
  const wasSkipped = !item.fix || item.fix.status === "skipped";

  const [activeTab, setActiveTab] = useState<FixTab>(
    hasSources ? "sources" : "reword"
  );
  const [refStyle, setRefStyle] = useState<ReferenceStyle>("APA");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const wordDiff = useMemo(() => {
    if (!item.verdict.reworded_sentence) return null;
    return computeWordDiff(
      item.cited_sentence.sentence,
      item.verdict.reworded_sentence
    );
  }, [item.cited_sentence.sentence, item.verdict.reworded_sentence]);

  // Choose the most helpful default tab whenever the selected citation changes
  useEffect(() => {
    setActiveTab(
      item.fix?.status === "found" &&
        (item.fix.alternative_sources?.length ?? 0) > 0
        ? "sources"
        : "reword"
    );
    setCopiedKey(null);
  }, [
    item.cited_sentence.sentence_id,
    item.fix?.status,
    item.fix?.alternative_sources?.length,
  ]);

  async function handleCopy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
    } catch {
      // Fallback for non-HTTPS / restricted clipboard contexts
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
    }
  }

  return (
    <section
      aria-label="Fix it for me"
      onMouseDown={() => onInteract?.()}
      className="rounded-xl border border-amber-400/90 bg-gradient-to-b from-amber-50/90 via-white to-white overflow-hidden shadow-sm dark:border-amber-500/50"
    >
      {/* Panel Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300/80 bg-amber-100/75 px-4 py-3 dark:border-amber-500/35 dark:bg-amber-950/60">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#171614] text-amber-300">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <div>
            <h4 className="text-xs font-semibold tracking-tight text-[#171614]">
              Fix it for me
            </h4>
            <p className="text-[11px] text-amber-950/75">
              Match your source honestly, or switch to a verified paper
            </p>
          </div>
        </div>

        {/* Two-Tab Switcher */}
        <div className="inline-flex rounded-lg border border-amber-200/90 bg-white/90 p-0.5 text-[11px] font-medium">
          <button
            type="button"
            onClick={() => setActiveTab("reword")}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition cursor-pointer ${
              activeTab === "reword"
                ? "bg-[#171614] text-white"
                : "text-stone-600 hover:text-[#171614]"
            }`}
          >
            <PenLine className="h-3 w-3" />
            Reword
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("sources")}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition cursor-pointer ${
              activeTab === "sources"
                ? "bg-[#171614] text-white"
                : "text-stone-600 hover:text-[#171614]"
            }`}
          >
            <BookCheck className="h-3 w-3" />
            Better sources
            {hasSources && (
              <span
                className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                  activeTab === "sources"
                    ? "bg-amber-300 text-[#171614]"
                    : "bg-emerald-100 text-emerald-800"
                }`}
              >
                {sources.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Applied Banner + Undo */}
      {appliedFix && (
        <div className="flex items-center justify-between gap-2 border-b border-emerald-200 bg-emerald-50/90 px-4 py-2.5 text-xs text-emerald-900">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            <span className="truncate font-medium">
              {appliedFix.type === "reword"
                ? "Reword applied to your draft"
                : `Swapped to ${appliedFix.newMarker ?? "verified source"} & updated references`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onUndoFix(item.cited_sentence.sentence_id)}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-900 hover:bg-emerald-50 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Undo
          </button>
        </div>
      )}

      {/* Tab Body */}
      <div className="p-4">
        {activeTab === "reword" ? (
          hasReword ? (
            <div className="space-y-3">
              {/* Before (with word-level removals highlighted) */}
              <div className="rounded-lg border border-stone-200/80 bg-stone-50/80 px-3.5 py-2.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                  Original phrasing
                </span>
                <p className="mt-1 font-serif text-[14px] leading-relaxed text-stone-500">
                  {wordDiff
                    ? wordDiff.origTokens.map((tok, idx) => (
                        <span key={`o-${idx}`}>
                          {idx > 0 ? " " : ""}
                          {tok.changed ? (
                            <span className="rounded bg-red-100/90 px-0.5 text-red-900 line-through decoration-red-500/80 dark:bg-red-950/80 dark:text-red-200">
                              {tok.text}
                            </span>
                          ) : (
                            tok.text
                          )}
                        </span>
                      ))
                    : item.cited_sentence.sentence}
                </p>
              </div>

              {/* After (with word-level honest replacements highlighted + compact feedback) */}
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/55 px-3.5 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-800">
                    Suggested honest reword
                  </span>
                  <div className="flex items-center gap-1.5">
                    {(() => {
                      const rewordKey = `reword:${item.cited_sentence.sentence_id}`;
                      const vote = getVote(rewordKey);
                      return (
                        <div className="inline-flex items-center gap-1 mr-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              onFeedback("reword", rewordKey, "Suggested reword", "up")
                            }
                            className={`inline-flex items-center rounded-md border p-1 transition cursor-pointer ${
                              vote === "up"
                                ? "border-emerald-600 bg-emerald-600 text-white"
                                : "border-emerald-200 bg-white text-stone-500 hover:border-emerald-400 hover:text-emerald-800"
                            }`}
                            title="Helpful reword"
                            aria-label="Thumbs up on reword"
                          >
                            <ThumbsUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onFeedback("reword", rewordKey, "Suggested reword", "down")
                            }
                            className={`inline-flex items-center rounded-md border p-1 transition cursor-pointer ${
                              vote === "down"
                                ? "border-red-600 bg-red-600 text-white"
                                : "border-emerald-200 bg-white text-stone-500 hover:border-red-400 hover:text-red-700"
                            }`}
                            title="Not helpful"
                            aria-label="Thumbs down on reword"
                          >
                            <ThumbsDown className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })()}

                    <button
                      type="button"
                      onClick={() => {
                        handleCopy(item.verdict.reworded_sentence!, "reword");
                        onFeedback(
                          "reword_copied",
                          `reword_copied:${item.cited_sentence.sentence_id}`,
                          "Copied reworded sentence",
                          "used"
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-900 transition hover:bg-emerald-50 cursor-pointer"
                    >
                      {copiedKey === "reword" ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-700" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Copy
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onApplyReword(item)}
                      disabled={appliedFix?.type === "reword"}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                        appliedFix?.type === "reword"
                          ? "bg-emerald-700 text-white cursor-default"
                          : "bg-[#171614] text-white hover:bg-[#2E2C28]"
                      }`}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {appliedFix?.type === "reword"
                        ? "Applied ✓"
                        : "Apply to essay"}
                    </button>
                  </div>
                </div>

                <p className="mt-1.5 font-serif text-[15px] leading-relaxed text-[#171614]">
                  {wordDiff
                    ? wordDiff.newTokens.map((tok, idx) => (
                        <span key={`n-${idx}`}>
                          {idx > 0 ? " " : ""}
                          {tok.changed ? (
                            <span className="rounded bg-emerald-200/75 px-0.5 font-medium text-emerald-950 dark:bg-emerald-900/75 dark:text-emerald-200">
                              {tok.text}
                            </span>
                          ) : (
                            tok.text
                          )}
                        </span>
                      ))
                    : item.verdict.reworded_sentence}
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-stone-200 bg-stone-50/70 p-4 text-center text-xs text-stone-600">
              <p>
                No reword is available for this citation (e.g. the source was not
                found or only an insufficient abstract was available).
              </p>
              <button
                type="button"
                onClick={() => setActiveTab("sources")}
                className="mt-2 inline-flex items-center gap-1 font-medium text-[#171614] underline underline-offset-2 cursor-pointer"
              >
                Check verified better sources instead
              </button>
            </div>
          )
        ) : (
          /* Better Sources Tab */
          <div className="space-y-3">
            {wasSkipped ? (
              <div className="rounded-lg border border-stone-200 bg-[#FAF9F6] p-4 text-center space-y-2.5">
                <p className="text-xs leading-relaxed text-stone-600">
                  Automatic fix search was turned off for this check. Search
                  scholarly databases now to find real papers that support your
                  sentence.
                </p>
                <button
                  type="button"
                  onClick={() => onRequestFix(item.cited_sentence.sentence_id)}
                  disabled={fixing}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#171614] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#2E2C28] disabled:opacity-60 cursor-pointer"
                >
                  {fixing ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Searching &amp; verifying papers…
                    </>
                  ) : (
                    <>
                      <Search className="h-3.5 w-3.5" />
                      Find better sources
                    </>
                  )}
                </button>
                {fixError && (
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-red-700">
                    <AlertCircle className="h-3.5 w-3.5" />
                    {fixError}
                  </p>
                )}
              </div>
            ) : hasSources ? (
              <>
                {/* Search Query + Citation Format Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {item.fix?.search_query ? (
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-stone-500">
                      <Search className="h-3 w-3 text-stone-400" />
                      <span className="font-mono text-[10.5px] text-stone-600">
                        “{item.fix.search_query}”
                      </span>
                    </span>
                  ) : (
                    <span className="text-[11px] text-stone-500">
                      Only judge-verified <strong className="text-emerald-800">SUPPORTS</strong> papers shown
                    </span>
                  )}

                  <div className="inline-flex items-center gap-1 text-[10px]">
                    <span className="text-stone-400">Ref format:</span>
                    <div className="inline-flex rounded-md border border-stone-200 bg-stone-50 p-0.5 font-mono font-medium">
                      {(["APA", "IEEE"] as ReferenceStyle[]).map((style) => (
                        <button
                          key={style}
                          type="button"
                          onClick={() => setRefStyle(style)}
                          className={`rounded px-1.5 py-0.5 transition cursor-pointer ${
                            refStyle === style
                              ? "bg-[#171614] text-white"
                              : "text-stone-600 hover:text-[#171614]"
                          }`}
                        >
                          {style}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Alternative Verified Source Cards */}
                <div className="space-y-3">
                  {sources.slice(0, 3).map((alt, idx) => {
                    const paper = alt.paper;
                    const ieeeMatch =
                      item.cited_sentence.citation_marker.match(/\[(\d+)\]/);
                    const ieeeIndex = ieeeMatch
                      ? Number(ieeeMatch[1])
                      : idx + 1;
                    const formattedRef = formatPaperReference(
                      paper,
                      refStyle,
                      ieeeIndex
                    );
                    const copyKey = `alt-${idx}-${refStyle}`;
                    const paperLink = paper.open_access_url
                      ? paper.open_access_url
                      : paper.doi
                        ? `https://doi.org/${paper.doi}`
                        : paper.openalex_id
                          ? `https://openalex.org/${paper.openalex_id}`
                          : null;

                    return (
                      <div
                        key={paper.openalex_id ?? paper.doi ?? `${paper.title}-${idx}`}
                        className="rounded-lg border border-stone-200 bg-white p-3.5 space-y-2.5 shadow-2xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                                Supports ({Math.round(alt.confidence * 100)}%)
                              </span>
                              {paper.year && (
                                <span className="font-mono text-[10px] text-stone-500">
                                  {paper.year}
                                </span>
                              )}
                            </div>

                            <h5 className="pt-0.5 font-serif text-[14.5px] font-medium leading-snug text-[#171614]">
                              {paper.title}
                            </h5>

                            <p className="text-[11px] text-stone-500">
                              {paper.authors.length > 0
                                ? paper.authors.join(", ")
                                : "Unknown authors"}
                              {paper.venue ? ` · ${paper.venue}` : ""}
                            </p>
                          </div>

                          {paperLink && (
                            <a
                              href={paperLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="shrink-0 rounded-md border border-stone-200 bg-[#FAF9F6] p-1.5 text-stone-600 hover:border-stone-300 hover:text-[#171614]"
                              title="Open paper"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>

                        {/* Quoted Supporting Evidence */}
                        <blockquote className="rounded-r-md border-l-2 border-emerald-500 bg-emerald-50/40 px-3 py-2 font-serif text-[13.5px] italic leading-relaxed text-[#171614]">
                          “{alt.evidence_quote}”
                        </blockquote>

                        {/* Optional Caution Note */}
                        {alt.note && (
                          <div className="flex items-start gap-1.5 rounded-md bg-amber-50/80 border border-amber-200/70 px-2.5 py-2 text-[11px] leading-relaxed text-amber-950">
                            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                            <span>{alt.note}</span>
                          </div>
                        )}

                        {/* Formatted Reference + Compact 👍/👎 + Copy & Use Source Buttons */}
                        <div className="space-y-2 border-t border-stone-100 pt-2">
                          <p className="truncate font-mono text-[10px] text-stone-400">
                            {formattedRef}
                          </p>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {(() => {
                              const altKey = `alt:${item.cited_sentence.sentence_id}:${idx}`;
                              const altVote = getVote(altKey);
                              return (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onFeedback(
                                        "alternative_source",
                                        altKey,
                                        paper.title,
                                        "up"
                                      )
                                    }
                                    className={`inline-flex items-center rounded-md border p-1 transition cursor-pointer ${
                                      altVote === "up"
                                        ? "border-emerald-600 bg-emerald-600 text-white"
                                        : "border-stone-200 bg-white text-stone-500 hover:border-emerald-400 hover:text-emerald-700"
                                    }`}
                                    title="Good supporting source"
                                    aria-label="Thumbs up on alternative source"
                                  >
                                    <ThumbsUp className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onFeedback(
                                        "alternative_source",
                                        altKey,
                                        paper.title,
                                        "down"
                                      )
                                    }
                                    className={`inline-flex items-center rounded-md border p-1 transition cursor-pointer ${
                                      altVote === "down"
                                        ? "border-red-600 bg-red-600 text-white"
                                        : "border-stone-200 bg-white text-stone-500 hover:border-red-400 hover:text-red-700"
                                    }`}
                                    title="Does not support sentence"
                                    aria-label="Thumbs down on alternative source"
                                  >
                                    <ThumbsDown className="h-3 w-3" />
                                  </button>
                                </div>
                              );
                            })()}

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  handleCopy(formattedRef, copyKey);
                                  onFeedback(
                                    "reference_copied",
                                    `ref_copied:${item.cited_sentence.sentence_id}:${idx}`,
                                    `${paper.title} (${refStyle})`,
                                    "used"
                                  );
                                }}
                                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-stone-300 bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-medium text-[#171614] transition hover:bg-stone-100 cursor-pointer"
                              >
                                {copiedKey === copyKey ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-700" />
                                    Copied {refStyle}
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    Copy {refStyle}
                                  </>
                                )}
                              </button>

                              {(() => {
                                const isThisApplied =
                                  appliedFix?.type === "swap_source" &&
                                  appliedFix.newPaperTitle === paper.title &&
                                  appliedFix.refStyle === refStyle;
                                return (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onApplySource(item, paper, refStyle, ieeeIndex)
                                    }
                                    disabled={isThisApplied}
                                    className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                                      isThisApplied
                                        ? "bg-emerald-700 text-white cursor-default"
                                        : "bg-[#171614] text-white hover:bg-[#2E2C28]"
                                    }`}
                                  >
                                    <CheckCircle2 className="h-3 w-3" />
                                    {isThisApplied ? "Applied ✓" : "Use this source"}
                                  </button>
                                );
                              })()}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              /* status === "none_found" */
              <div className="rounded-lg border border-dashed border-stone-300 bg-[#FAF9F6] p-4 text-center space-y-2">
                <p className="text-xs font-medium text-[#171614]">
                  We couldn't find a paper that supports this sentence.
                </p>
                <p className="text-[11px] leading-relaxed text-stone-500">
                  We only suggest real papers our judge verifies as{" "}
                  <strong>SUPPORTS</strong>. Consider rewording your sentence to
                  match what your cited source actually found.
                </p>
                {hasReword && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("reword")}
                    className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-[#171614] hover:bg-stone-50 cursor-pointer"
                  >
                    <PenLine className="h-3.5 w-3.5" />
                    View suggested reword
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
