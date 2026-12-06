import { useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  List,
  Sparkles,
} from "lucide-react";
import type { CheckResultItem } from "../types/api";
import {
  buildRevisedDocumentText,
  computeReferenceChanges,
  downloadTextFile,
  matchesReferenceLine,
  type AppliedFix,
} from "../utils/applyFixes";
import type { VerdictFilter } from "./SummaryBar";
import { VERDICT_META } from "../utils/verdictMeta";

interface DocumentViewProps {
  rawText: string;
  results: CheckResultItem[];
  selectedId: string | null;
  onSelect: (sentenceId: string) => void;
  activeFilter: VerdictFilter;
  appliedFixes: Record<string, AppliedFix>;
}

type ViewMode = "document" | "list";

const REF_HEADING_REGEX =
  /^\s*(references|reference list|bibliography|works cited)\s*:?\s*$/i;

function splitBodyAndReferences(rawText: string): {
  bodyParagraphs: string[];
  referenceHeading: string | null;
  referenceLines: string[];
} {
  const lines = rawText.split(/\r?\n/);
  const refIndex = lines.findIndex((line) => REF_HEADING_REGEX.test(line));

  if (refIndex === -1) {
    const bodyParagraphs = rawText
      .split(/\r?\n\s*\r?\n/)
      .map((p) => p.trim())
      .filter(Boolean);
    return { bodyParagraphs, referenceHeading: null, referenceLines: [] };
  }

  const bodyRaw = lines.slice(0, refIndex).join("\n");
  const bodyParagraphs = bodyRaw
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const referenceHeading = lines[refIndex].trim();
  const referenceLines = lines
    .slice(refIndex + 1)
    .map((l) => l.trim())
    .filter(Boolean);

  return { bodyParagraphs, referenceHeading, referenceLines };
}

interface IndexedEntry {
  item: CheckResultItem;
  index: number;
}

interface TextSpanGroup {
  start: number;
  end: number;
  entries: IndexedEntry[];
}

const VERDICT_SEVERITY: Record<string, number> = {
  CONTRADICTS: 5,
  OVERSTATES: 4,
  NOT_MENTIONED: 3,
  CANT_TELL: 2,
  SUPPORTS: 1,
};

function findSentenceRange(
  haystack: string,
  needle: string
): { start: number; end: number } | null {
  const trimmed = needle.trim();
  if (!trimmed) return null;
  const exactPos = haystack.indexOf(trimmed);
  if (exactPos !== -1) {
    return { start: exactPos, end: exactPos + trimmed.length };
  }
  // Whitespace-tolerant fallback for soft line breaks or double spaces
  const escaped = trimmed
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s+");
  try {
    const match = new RegExp(escaped).exec(haystack);
    if (match) {
      return { start: match.index, end: match.index + match[0].length };
    }
  } catch {
    // Ignore malformed regex
  }
  return null;
}

function renderAnnotatedParagraph(
  paragraph: string,
  indexedResults: IndexedEntry[],
  selectedId: string | null,
  activeFilter: VerdictFilter,
  appliedFixes: Record<string, AppliedFix>,
  onSelect: (id: string) => void
): ReactNode {
  const groupMap = new Map<string, TextSpanGroup>();

  for (const entry of indexedResults) {
    const range = findSentenceRange(
      paragraph,
      entry.item.cited_sentence.sentence
    );
    if (!range) continue;
    const key = `${range.start}:${range.end}`;
    const existing = groupMap.get(key);
    if (existing) {
      existing.entries.push(entry);
    } else {
      groupMap.set(key, { start: range.start, end: range.end, entries: [entry] });
    }
  }

  const groups = Array.from(groupMap.values());
  if (groups.length === 0) {
    return paragraph;
  }

  groups.sort((a, b) => a.start - b.start);
  const nonOverlapping: TextSpanGroup[] = [];
  let cursor = 0;
  for (const group of groups) {
    if (group.start >= cursor) {
      nonOverlapping.push(group);
      cursor = group.end;
    }
  }

  const nodes: ReactNode[] = [];
  let pos = 0;

  for (const group of nonOverlapping) {
    if (group.start > pos) {
      nodes.push(
        <span key={`plain-${pos}`}>{paragraph.slice(pos, group.start)}</span>
      );
    }

    const activeEntry =
      group.entries.find(
        (e) => e.item.cited_sentence.sentence_id === selectedId
      ) ??
      group.entries.reduce((best, curr) => {
        const bestSev = VERDICT_SEVERITY[best.item.verdict.label] ?? 0;
        const currSev = VERDICT_SEVERITY[curr.item.verdict.label] ?? 0;
        return currSev > bestSev ? curr : best;
      }, group.entries[0]);

    const allFixed = group.entries.every(
      (e) => Boolean(appliedFixes[e.item.cited_sentence.sentence_id])
    );
    const activeFix =
      appliedFixes[activeEntry.item.cited_sentence.sentence_id] ??
      group.entries
        .map((e) => appliedFixes[e.item.cited_sentence.sentence_id])
        .find(Boolean);
    const meta = VERDICT_META[activeEntry.item.verdict.label];
    const isGroupSelected = group.entries.some(
      (e) => e.item.cited_sentence.sentence_id === selectedId
    );
    const matchesFilter =
      activeFilter === "ALL" ||
      group.entries.some((e) => e.item.verdict.label === activeFilter);

    const displaySentence = activeFix
      ? activeFix.updatedSentence
      : paragraph.slice(group.start, group.end);

    nodes.push(
      <span
        key={`grp-${group.start}-${group.end}`}
        role="button"
        tabIndex={0}
        onClick={() => onSelect(activeEntry.item.cited_sentence.sentence_id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect(activeEntry.item.cited_sentence.sentence_id);
          }
        }}
        className={`inline text-left rounded-[4px] px-1 py-0.5 border-b-2 transition-all duration-150 cursor-pointer ${
          allFixed
            ? "bg-emerald-100/85 hover:bg-emerald-100 border-emerald-600 dark:bg-emerald-950/65 dark:hover:bg-emerald-900/65 dark:border-emerald-400"
            : `${meta.highlightBg} ${meta.highlightBorder}`
        } ${
          isGroupSelected
            ? "ring-2 ring-[#171614] ring-offset-1 dark:ring-offset-[#1b1917] shadow-xs"
            : ""
        } ${matchesFilter ? "opacity-100" : "opacity-30 hover:opacity-75"}`}
        title={
          allFixed
            ? "Fixed in draft — Click to inspect or undo"
            : `${meta.shortTitle} — Click to inspect evidence`
        }
      >
        <span>{displaySentence}</span>
        {group.entries.map(({ item, index }) => {
          const sid = item.cited_sentence.sentence_id;
          const applied = appliedFixes[sid];
          const entryMeta = VERDICT_META[item.verdict.label];
          const isSelected = selectedId === sid;

          return applied ? (
            <button
              key={sid}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelect(sid);
              }}
              className="ml-1 inline-flex items-center gap-0.5 rounded bg-emerald-700 px-1.5 py-0.5 font-sans text-[9.5px] font-semibold leading-none text-white align-super cursor-pointer"
              title={`Citation #${index + 1} fixed`}
            >
              FIXED ✓
            </button>
          ) : (
            <button
              key={sid}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelect(sid);
              }}
              className={`ml-1 inline-flex items-center justify-center rounded px-1 py-0.5 font-mono text-[10px] font-semibold leading-none align-super cursor-pointer ${
                isSelected
                  ? "bg-[#171614] text-white"
                  : `${entryMeta.badgeBg} ${entryMeta.badgeText} border ${entryMeta.badgeBorder}`
              }`}
              title={`Inspect ${item.cited_sentence.citation_marker} (${entryMeta.shortTitle})`}
            >
              {index + 1}
            </button>
          );
        })}
      </span>
    );

    pos = group.end;
  }

  if (pos < paragraph.length) {
    nodes.push(<span key={`tail-${pos}`}>{paragraph.slice(pos)}</span>);
  }

  return nodes;
}

export function DocumentView({
  rawText,
  results,
  selectedId,
  onSelect,
  activeFilter,
  appliedFixes,
}: DocumentViewProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("document");
  const [copiedDraft, setCopiedDraft] = useState(false);

  const appliedCount = Object.keys(appliedFixes).length;

  const indexedResults = useMemo(
    () => results.map((item, index) => ({ item, index })),
    [results]
  );

  const selectedItem = useMemo(
    () =>
      results.find((r) => r.cited_sentence.sentence_id === selectedId) ?? null,
    [results, selectedId]
  );

  const { addedReferences, replacedReferences } = useMemo(
    () => computeReferenceChanges(results, appliedFixes),
    [results, appliedFixes]
  );

  const { bodyParagraphs, referenceHeading, referenceLines, hasMatchedInRaw } =
    useMemo(() => {
      const fallbackRefs = Array.from(
        new Set(
          results
            .map((r) => r.cited_sentence.reference_raw?.trim())
            .filter((ref): ref is string => Boolean(ref))
        )
      );

      if (!rawText.trim()) {
        return {
          bodyParagraphs: [] as string[],
          referenceHeading: fallbackRefs.length > 0 ? "References" : null,
          referenceLines: fallbackRefs,
          hasMatchedInRaw: false,
        };
      }
      const parsed = splitBodyAndReferences(rawText);
      const bodyJoined = parsed.bodyParagraphs.join("\n");
      const anyMatched = results.some((r) =>
        Boolean(findSentenceRange(bodyJoined, r.cited_sentence.sentence))
      );
      return {
        ...parsed,
        referenceHeading:
          parsed.referenceHeading ??
          (fallbackRefs.length > 0 ? "References" : null),
        referenceLines:
          parsed.referenceLines.length > 0
            ? parsed.referenceLines
            : fallbackRefs,
        hasMatchedInRaw: anyMatched,
      };
    }, [rawText, results]);

  const fallbackParagraphGroups = useMemo(() => {
    const groups = new Map<number, { item: CheckResultItem; index: number }[]>();
    for (const entry of indexedResults) {
      const pIdx = entry.item.cited_sentence.paragraph_index ?? 0;
      const existing = groups.get(pIdx) ?? [];
      existing.push(entry);
      groups.set(pIdx, existing);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0] - b[0]);
  }, [indexedResults]);

  const filteredIndexed = useMemo(
    () =>
      indexedResults.filter(({ item }) =>
        activeFilter === "ALL" ? true : item.verdict.label === activeFilter
      ),
    [indexedResults, activeFilter]
  );

  async function handleCopyRevisedDraft() {
    const revised = buildRevisedDocumentText(rawText, results, appliedFixes);
    try {
      await navigator.clipboard.writeText(revised);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = revised;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopiedDraft(true);
    window.setTimeout(() => setCopiedDraft(false), 1800);
  }

  function handleDownloadRevisedDraft() {
    const revised = buildRevisedDocumentText(rawText, results, appliedFixes);
    downloadTextFile(
      revised,
      `citecheck_revised_draft_${new Date().toISOString().slice(0, 10)}.txt`
    );
  }

  return (
    <section className="manuscript-surface rounded-xl overflow-hidden flex flex-col">
      {/* Pane Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200/80 bg-[#FAF9F6]/80 px-5 py-3">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-stone-500" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-600">
            Annotated Manuscript
          </h3>
          <span className="rounded-full bg-stone-200/70 px-2 py-0.5 font-mono text-[10px] font-medium text-stone-600">
            {filteredIndexed.length}/{results.length}
          </span>
        </div>

        {/* View Toggle */}
        <div className="inline-flex rounded-lg border border-stone-200 bg-white p-0.5 text-xs font-medium">
          <button
            type="button"
            onClick={() => setViewMode("document")}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition cursor-pointer ${
              viewMode === "document"
                ? "bg-[#171614] text-white"
                : "text-stone-600 hover:text-[#171614]"
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Document
          </button>
          <button
            type="button"
            onClick={() => setViewMode("list")}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition cursor-pointer ${
              viewMode === "list"
                ? "bg-[#171614] text-white"
                : "text-stone-600 hover:text-[#171614]"
            }`}
          >
            <List className="h-3.5 w-3.5" />
            List
          </button>
        </div>
      </div>

      {/* Export Fixed Draft Bar (visible as soon as ≥1 fix is applied) */}
      {appliedCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-200/90 bg-emerald-50/85 px-5 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-emerald-950 font-medium">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            <span>
              {appliedCount} {appliedCount === 1 ? "fix" : "fixes"} applied to
              draft
              {addedReferences.length > 0 &&
                ` · ${addedReferences.length} new reference${
                  addedReferences.length === 1 ? "" : "s"
                }`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyRevisedDraft}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-950 transition hover:bg-emerald-50 cursor-pointer"
            >
              {copiedDraft ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                  Copied draft
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy revised essay
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadRevisedDraft}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#171614] px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-[#2E2C28] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Download .txt
            </button>
          </div>
        </div>
      )}

      {/* Body */}
      {viewMode === "document" ? (
        <div className="px-6 py-7 sm:px-8">
          <p className="mb-5 text-[11px] font-medium uppercase tracking-wider text-stone-400">
            Click any highlighted citation to inspect evidence &amp; apply fixes
          </p>

          {hasMatchedInRaw ? (
            <article className="space-y-5 font-serif text-[17px] leading-[1.8] text-[#1C1B18]">
              {bodyParagraphs.map((para, pIdx) => (
                <p key={`p-${pIdx}`}>
                  {renderAnnotatedParagraph(
                    para,
                    indexedResults,
                    selectedId,
                    activeFilter,
                    appliedFixes,
                    onSelect
                  )}
                </p>
              ))}
            </article>
          ) : (
            <article className="space-y-5 font-serif text-[17px] leading-[1.8] text-[#1C1B18]">
              {fallbackParagraphGroups.map(([pIdx, entries]) => (
                <p key={`fp-${pIdx}`} className="space-x-1.5">
                  {entries.map(({ item, index }) => {
                    const sid = item.cited_sentence.sentence_id;
                    const applied = appliedFixes[sid];
                    const meta = VERDICT_META[item.verdict.label];
                    const isSelected = selectedId === sid;
                    const matchesFilter =
                      activeFilter === "ALL" ||
                      item.verdict.label === activeFilter;

                    return (
                      <button
                        key={sid}
                        type="button"
                        onClick={() => onSelect(sid)}
                        className={`inline text-left rounded-[4px] px-1 py-0.5 border-b-2 transition-all duration-150 cursor-pointer ${
                          applied
                            ? "bg-emerald-100/85 hover:bg-emerald-100 border-emerald-600 dark:bg-emerald-950/65 dark:hover:bg-emerald-900/65 dark:border-emerald-400"
                            : `${meta.highlightBg} ${meta.highlightBorder}`
                        } ${
                          isSelected
                            ? "ring-2 ring-[#171614] ring-offset-1 dark:ring-offset-[#1b1917] shadow-xs"
                            : ""
                        } ${
                          matchesFilter
                            ? "opacity-100"
                            : "opacity-30 hover:opacity-75"
                        }`}
                      >
                        <span>
                          {applied
                            ? applied.updatedSentence
                            : item.cited_sentence.sentence}
                        </span>
                        {applied ? (
                          <sup className="ml-1 inline-flex items-center rounded bg-emerald-700 px-1.5 py-0.5 font-sans text-[9.5px] font-semibold leading-none text-white align-super">
                            FIXED ✓
                          </sup>
                        ) : (
                          <sup
                            className={`ml-1 inline-flex items-center justify-center rounded px-1 py-0.5 font-mono text-[10px] font-semibold leading-none align-super ${
                              isSelected
                                ? "bg-[#171614] text-white"
                                : `${meta.badgeBg} ${meta.badgeText} border ${meta.badgeBorder}`
                            }`}
                          >
                            {index + 1}
                          </sup>
                        )}
                      </button>
                    );
                  })}
                </p>
              ))}
            </article>
          )}

          {/* Reference List Section (synced with active citation & auto-updated on source swaps) */}
          {(referenceLines.length > 0 || addedReferences.length > 0) && (
            <div className="mt-9 border-t border-stone-200 pt-6">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-serif text-sm font-semibold tracking-wide text-stone-700">
                  {referenceHeading || "References"}
                </h4>
                {addedReferences.length > 0 && (
                  <span className="font-mono text-[10px] text-emerald-700">
                    Auto-updated
                  </span>
                )}
              </div>

              <ul className="mt-3 space-y-2 text-xs leading-relaxed text-stone-500">
                {referenceLines.map((line, rIdx) => {
                  const isReplaced = Array.from(replacedReferences).some(
                    (oldRef) => matchesReferenceLine(line, oldRef)
                  );
                  const isActiveRef =
                    !isReplaced &&
                    Boolean(selectedItem?.cited_sentence.reference_raw) &&
                    matchesReferenceLine(
                      line,
                      selectedItem!.cited_sentence.reference_raw!
                    );

                  return (
                    <li
                      key={`ref-${rIdx}`}
                      className={`rounded-md px-2.5 py-1.5 pl-6 -indent-3.5 transition ${
                        isReplaced
                          ? "bg-stone-100/70 text-stone-400 line-through"
                          : isActiveRef
                            ? "bg-amber-50/90 text-[#171614] font-medium ring-1 ring-amber-300/70"
                            : "hover:bg-stone-50"
                      }`}
                    >
                      {line}
                      {isReplaced && (
                        <span className="ml-2 inline-block no-underline rounded bg-stone-200 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-stone-600">
                          REPLACED
                        </span>
                      )}
                    </li>
                  );
                })}

                {addedReferences.map((newRef, idx) => (
                  <li
                    key={`new-ref-${idx}`}
                    className="rounded-md border border-emerald-200 bg-emerald-50/75 px-2.5 py-1.5 pl-6 -indent-3.5 text-[#171614] font-medium"
                  >
                    {newRef}
                    <span className="ml-2 inline-block rounded bg-emerald-700 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white">
                      NEW
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        /* List View */
        <div className="divide-y divide-stone-100">
          {filteredIndexed.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-stone-500">
              No citations match the active verdict filter.
            </div>
          ) : (
            filteredIndexed.map(({ item, index }) => {
              const sid = item.cited_sentence.sentence_id;
              const applied = appliedFixes[sid];
              const meta = VERDICT_META[item.verdict.label];
              const isSelected = selectedId === sid;
              const hasFix = item.fix?.status === "found";
              const hasProblems =
                !item.paper_match.matched ||
                item.paper_match.problems.length > 0;

              return (
                <button
                  key={sid}
                  type="button"
                  onClick={() => onSelect(sid)}
                  className={`w-full text-left px-5 py-4 transition cursor-pointer flex flex-col gap-2 ${
                    isSelected
                      ? "bg-[#FAF7F0] border-l-[3px] border-l-[#171614]"
                      : "hover:bg-stone-50/80 border-l-[3px] border-l-transparent"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-stone-400">
                        #{index + 1}
                      </span>
                      {applied ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                          <CheckCircle2 className="h-3 w-3" />
                          Fixed
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${meta.badgeBg} ${meta.badgeText} ${meta.badgeBorder}`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${meta.dotColor}`}
                          />
                          {meta.shortTitle}
                        </span>
                      )}
                      {hasProblems && !applied && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 border border-amber-200">
                          <AlertTriangle className="h-3 w-3" />
                          Ref issue
                        </span>
                      )}
                    </div>

                    {hasFix && !applied && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800">
                        <Sparkles className="h-3 w-3 text-amber-600" />
                        Fix ready
                      </span>
                    )}
                  </div>

                  <p className="font-serif text-[15px] leading-relaxed text-[#171614]">
                    {applied
                      ? applied.updatedSentence
                      : item.cited_sentence.sentence}
                  </p>

                  <p className="text-xs text-stone-500 truncate">
                    {applied?.newPaperTitle
                      ? `Swapped to: ${applied.newPaperTitle}`
                      : item.paper_match.paper
                        ? `${item.paper_match.paper.title}${
                            item.paper_match.paper.year
                              ? ` (${item.paper_match.paper.year})`
                              : ""
                          }`
                        : "Source not matched in scholarly databases"}
                  </p>
                </button>
              );
            })
          )}
        </div>
      )}
    </section>
  );
}
