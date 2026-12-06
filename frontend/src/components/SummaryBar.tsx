import {
  CheckCircle2,
  FileCheck2,
  Lock,
  PenLine,
  Plus,
  Scale,
  Sparkles,
} from "lucide-react";
import type { CheckSummary, JudgeMode, VerdictLabel } from "../types/api";
import { VERDICT_META, VERDICT_ORDER } from "../utils/verdictMeta";

export type VerdictFilter = VerdictLabel | "ALL";

interface SummaryBarProps {
  summary: CheckSummary;
  flaggedCount?: number;
  fullTextCount?: number;
  activeFilter: VerdictFilter;
  onFilterChange: (next: VerdictFilter) => void;
  sourceLabel?: string;
  useMock?: boolean;
  judgeMode?: JudgeMode;
  appliedFixesCount?: number;
  draftLabel?: string;
  onEditAssignment?: () => void;
  onNewCheck?: () => void;
}

export function SummaryBar({
  summary,
  flaggedCount: flaggedCountProp,
  fullTextCount = 0,
  activeFilter,
  onFilterChange,
  useMock = false,
  judgeMode = "nli",
  appliedFixesCount = 0,
  draftLabel,
  onEditAssignment,
  onNewCheck,
}: SummaryBarProps) {
  const total = summary.total || 0;
  const flaggedCount =
    flaggedCountProp ??
    summary.CONTRADICTS + summary.OVERSTATES + summary.NOT_MENTIONED;

  return (
    <section
      aria-label="Citation verdict summary"
      className="paper-card rounded-xl px-5 py-4 space-y-3"
    >
      {/* Top Row: Compact Headline + Mode/PDF Meta + Fixes & Edit Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <h2 className="font-serif text-lg font-medium text-[#171614] sm:text-xl">
              {total} {total === 1 ? "citation" : "citations"} checked
            </h2>
            {flaggedCount > 0 ? (
              <span className="text-xs font-medium text-stone-500">
                · {flaggedCount} flagged
              </span>
            ) : (
              <span className="text-xs font-medium text-emerald-700">
                · All clear
              </span>
            )}
            {draftLabel && (
              <span className="hidden text-xs text-stone-400 sm:inline">
                · {draftLabel}
              </span>
            )}
          </div>

          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
            {judgeMode === "both" ? (
              <span className="inline-flex items-center gap-1 font-medium text-amber-800">
                <Scale className="h-3 w-3" />
                Compare: CiteCheck AI vs Gemini
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 font-medium text-emerald-800">
                <Lock className="h-3 w-3" />
                Private CiteCheck AI · 100% Local
              </span>
            )}
            {fullTextCount > 0 && (
              <>
                <span className="text-stone-300">·</span>
                <span className="inline-flex items-center gap-1 text-stone-600">
                  <FileCheck2 className="h-3 w-3 text-emerald-700" />
                  {fullTextCount} full-text {fullTextCount === 1 ? "PDF" : "PDFs"} read
                </span>
              </>
            )}
            {useMock && (
              <>
                <span className="text-stone-300">·</span>
                <span className="font-mono text-[10px] text-amber-700">
                  Mock preview
                </span>
              </>
            )}
          </div>
        </div>

        {/* Right Cluster: Applied Progress + Verified Fixes + Integrated Edit Assignment */}
        <div className="flex flex-wrap items-center gap-2">
          {appliedFixesCount > 0 && (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/90 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-900">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
              <span>
                <strong>{appliedFixesCount}</strong>
                {flaggedCount > 0 ? ` of ${flaggedCount}` : ""} fixed ✓
              </span>
            </div>
          )}

          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/80 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-950">
            <Sparkles className="h-3.5 w-3.5 text-amber-600" />
            <span>
              <strong>{summary.fixes_found}</strong>{" "}
              {summary.fixes_found === 1 ? "verified fix" : "verified fixes"}
            </span>
          </div>

          {onEditAssignment && (
            <button
              type="button"
              onClick={onEditAssignment}
              className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-[#FAF9F6] px-3 py-1 text-xs font-medium text-[#171614] transition hover:border-stone-400 hover:bg-stone-100 cursor-pointer"
            >
              <PenLine className="h-3 w-3 text-stone-500" />
              Edit draft
            </button>
          )}

          {onNewCheck && (
            <button
              type="button"
              onClick={onNewCheck}
              className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-[#171614] transition hover:border-[#171614] hover:bg-stone-50 cursor-pointer"
              title="Start a new citation check on the main page"
            >
              <Plus className="h-3.5 w-3.5 text-stone-500" />
              New check
            </button>
          )}
        </div>
      </div>

      {/* Slim Proportional Distribution Strip */}
      {total > 0 && (
        <div
          className="flex h-1.5 w-full overflow-hidden rounded-full bg-stone-100"
          role="img"
          aria-label="Verdict distribution bar"
        >
          {VERDICT_ORDER.map((label) => {
            const count = summary[label];
            if (!count) return null;
            const pct = (count / total) * 100;
            return (
              <div
                key={label}
                style={{ width: `${pct}%` }}
                className={`${VERDICT_META[label].barColor} transition-all duration-300`}
                title={`${VERDICT_META[label].shortTitle}: ${count}`}
              />
            );
          })}
        </div>
      )}

      {/* Compact Single-Row Verdict Filter Pill Strip */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onFilterChange("ALL")}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
            activeFilter === "ALL"
              ? "border-[#171614] bg-[#171614] text-white"
              : "border-stone-200 bg-[#FAF9F6]/70 text-stone-600 hover:border-stone-300 hover:text-[#171614]"
          }`}
        >
          <span>All</span>
          <span
            className={`font-mono text-[11px] font-semibold ${
              activeFilter === "ALL"
                ? "text-stone-300 dark:text-stone-600"
                : "text-stone-500"
            }`}
          >
            {total}
          </span>
        </button>

        {VERDICT_ORDER.map((label) => {
          const meta = VERDICT_META[label];
          const count = summary[label];
          const isActive = activeFilter === label;

          return (
            <button
              key={label}
              type="button"
              onClick={() => onFilterChange(isActive ? "ALL" : label)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                isActive
                  ? `${meta.tileActiveRing} ring-2 text-[#171614]`
                  : count === 0
                    ? "border-stone-200/70 bg-white/60 text-stone-400 hover:border-stone-300 hover:text-stone-600"
                    : "border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-50"
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${meta.dotColor}`} />
              <span>{meta.shortTitle}</span>
              <span className="font-mono text-[11px] font-semibold text-[#171614]">
                {count}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
