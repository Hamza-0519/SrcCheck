import { useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  BookOpen,
  FileText,
  List,
  Sparkles,
} from "lucide-react";
import type { CheckResultItem } from "../types/api";
import type { VerdictFilter } from "./SummaryBar";
import { VERDICT_META } from "../utils/verdictMeta";

interface DocumentViewProps {
  rawText: string;
  results: CheckResultItem[];
  selectedId: string | null;
  onSelect: (sentenceId: string) => void;
  activeFilter: VerdictFilter;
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

interface TextSpan {
  start: number;
  end: number;
  item: CheckResultItem;
  index: number;
}

function renderAnnotatedParagraph(
  paragraph: string,
  indexedResults: { item: CheckResultItem; index: number }[],
  selectedId: string | null,
  activeFilter: VerdictFilter,
  onSelect: (id: string) => void
): ReactNode {
  const spans: TextSpan[] = [];

  for (const entry of indexedResults) {
    const needle = entry.item.cited_sentence.sentence.trim();
    if (!needle) continue;
    const pos = paragraph.indexOf(needle);
    if (pos !== -1) {
      spans.push({
        start: pos,
        end: pos + needle.length,
        item: entry.item,
        index: entry.index,
      });
    }
  }

  if (spans.length === 0) {
    return paragraph;
  }

  // Sort by start offset and drop overlapping duplicates (e.g. multi-citation same sentence)
  spans.sort((a, b) => a.start - b.start);
  const nonOverlapping: TextSpan[] = [];
  let cursor = 0;
  for (const span of spans) {
    if (span.start >= cursor) {
      nonOverlapping.push(span);
      cursor = span.end;
    }
  }

  const nodes: ReactNode[] = [];
  let pos = 0;

  for (const span of nonOverlapping) {
    if (span.start > pos) {
      nodes.push(
        <span key={`plain-${pos}`}>{paragraph.slice(pos, span.start)}</span>
      );
    }

    const { item, index } = span;
    const meta = VERDICT_META[item.verdict.label];
    const isSelected = selectedId === item.cited_sentence.sentence_id;
    const matchesFilter =
      activeFilter === "ALL" || item.verdict.label === activeFilter;

    nodes.push(
      <button
        key={item.cited_sentence.sentence_id}
        type="button"
        onClick={() => onSelect(item.cited_sentence.sentence_id)}
        className={`inline text-left rounded-[4px] px-1 py-0.5 border-b-2 transition-all duration-150 cursor-pointer ${
          meta.highlightBg
        } ${meta.highlightBorder} ${
          isSelected
            ? "ring-2 ring-[#171614] ring-offset-1 shadow-xs"
            : ""
        } ${matchesFilter ? "opacity-100" : "opacity-30 hover:opacity-75"}`}
        title={`${meta.shortTitle} — Click to inspect evidence`}
      >
        <span>{paragraph.slice(span.start, span.end)}</span>
        <sup
          className={`ml-1 inline-flex items-center justify-center rounded px-1 py-0.5 font-mono text-[10px] font-semibold leading-none align-super ${
            isSelected
              ? "bg-[#171614] text-white"
              : `${meta.badgeBg} ${meta.badgeText} border ${meta.badgeBorder}`
          }`}
        >
          {index + 1}
        </sup>
      </button>
    );

    pos = span.end;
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
}: DocumentViewProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("document");

  const indexedResults = useMemo(
    () => results.map((item, index) => ({ item, index })),
    [results]
  );

  const selectedItem = useMemo(
    () =>
      results.find((r) => r.cited_sentence.sentence_id === selectedId) ?? null,
    [results, selectedId]
  );

  const { bodyParagraphs, referenceHeading, referenceLines, hasMatchedInRaw } =
    useMemo(() => {
      if (!rawText.trim()) {
        return {
          bodyParagraphs: [] as string[],
          referenceHeading: null as string | null,
          referenceLines: [] as string[],
          hasMatchedInRaw: false,
        };
      }
      const parsed = splitBodyAndReferences(rawText);
      const bodyJoined = parsed.bodyParagraphs.join("\n");
      const anyMatched = results.some((r) =>
        bodyJoined.includes(r.cited_sentence.sentence.trim())
      );
      return { ...parsed, hasMatchedInRaw: anyMatched };
    }, [rawText, results]);

  // Fallback paragraphs grouped by paragraph_index (e.g. uploaded PDF/DOCX without raw text)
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

      {/* Body */}
      {viewMode === "document" ? (
        <div className="px-6 py-7 sm:px-8">
          <p className="mb-5 text-[11px] font-medium uppercase tracking-wider text-stone-400">
            Click any highlighted citation to inspect evidence &amp; fixes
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
                    const meta = VERDICT_META[item.verdict.label];
                    const isSelected =
                      selectedId === item.cited_sentence.sentence_id;
                    const matchesFilter =
                      activeFilter === "ALL" ||
                      item.verdict.label === activeFilter;

                    return (
                      <button
                        key={item.cited_sentence.sentence_id}
                        type="button"
                        onClick={() => onSelect(item.cited_sentence.sentence_id)}
                        className={`inline text-left rounded-[4px] px-1 py-0.5 border-b-2 transition-all duration-150 cursor-pointer ${
                          meta.highlightBg
                        } ${meta.highlightBorder} ${
                          isSelected
                            ? "ring-2 ring-[#171614] ring-offset-1 shadow-xs"
                            : ""
                        } ${
                          matchesFilter
                            ? "opacity-100"
                            : "opacity-30 hover:opacity-75"
                        }`}
                      >
                        <span>{item.cited_sentence.sentence}</span>
                        <sup
                          className={`ml-1 inline-flex items-center justify-center rounded px-1 py-0.5 font-mono text-[10px] font-semibold leading-none align-super ${
                            isSelected
                              ? "bg-[#171614] text-white"
                              : `${meta.badgeBg} ${meta.badgeText} border ${meta.badgeBorder}`
                          }`}
                        >
                          {index + 1}
                        </sup>
                      </button>
                    );
                  })}
                </p>
              ))}
            </article>
          )}

          {/* Reference List Section (softly synced to active citation) */}
          {referenceLines.length > 0 && (
            <div className="mt-9 border-t border-stone-200 pt-6">
              <h4 className="font-serif text-sm font-semibold tracking-wide text-stone-700">
                {referenceHeading || "References"}
              </h4>
              <ul className="mt-3 space-y-2 text-xs leading-relaxed text-stone-500">
                {referenceLines.map((line, rIdx) => {
                  const isActiveRef =
                    Boolean(selectedItem?.cited_sentence.reference_raw) &&
                    line
                      .toLowerCase()
                      .includes(
                        selectedItem!.cited_sentence.reference_raw!
                          .slice(0, 32)
                          .toLowerCase()
                      );

                  return (
                    <li
                      key={`ref-${rIdx}`}
                      className={`rounded-md px-2.5 py-1.5 pl-6 -indent-3.5 transition ${
                        isActiveRef
                          ? "bg-amber-50/90 text-[#171614] font-medium ring-1 ring-amber-300/70"
                          : "hover:bg-stone-50"
                      }`}
                    >
                      {line}
                    </li>
                  );
                })}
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
              const meta = VERDICT_META[item.verdict.label];
              const isSelected = selectedId === item.cited_sentence.sentence_id;
              const hasFix = item.fix?.status === "found";
              const hasProblems =
                !item.paper_match.matched || item.paper_match.problems.length > 0;

              return (
                <button
                  key={item.cited_sentence.sentence_id}
                  type="button"
                  onClick={() => onSelect(item.cited_sentence.sentence_id)}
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
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${meta.badgeBg} ${meta.badgeText} ${meta.badgeBorder}`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${meta.dotColor}`}
                        />
                        {meta.shortTitle}
                      </span>
                      {hasProblems && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 border border-amber-200">
                          <AlertTriangle className="h-3 w-3" />
                          Ref issue
                        </span>
                      )}
                    </div>

                    {hasFix && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800">
                        <Sparkles className="h-3 w-3 text-amber-600" />
                        Fix ready
                      </span>
                    )}
                  </div>

                  <p className="font-serif text-[15px] leading-relaxed text-[#171614]">
                    {item.cited_sentence.sentence}
                  </p>

                  <p className="text-xs text-stone-500 truncate">
                    {item.paper_match.paper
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
