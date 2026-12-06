import { CheckCircle2, FileCheck2, Lock, Scale, Sparkles } from "lucide-react";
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
}: SummaryBarProps) {
  const total = summary.total || 0;
  const flaggedCount =
    flaggedCountProp ??
    summary.CONTRADICTS + summary.OVERSTATES + summary.NOT_MENTIONED;

  return (
    <section
      aria-label="Citation verdict summary"
      className="paper-card rounded-xl p-5"
    >
      {/* Top Row: Headline count + Fixes Ready Pill */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-baseline gap-2.5">
            <h2 className="font-serif text-xl font-medium text-[#171614]">
              {total} {total === 1 ? "citation" : "citations"} checked
            </h2>
            {flaggedCount > 0 ? (
              <span className="text-xs font-medium text-stone-500">
                · {flaggedCount} flagged for review
              </span>
            ) : (
              <span className="text-xs font-medium text-emerald-700">
                · All clear
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
            {judgeMode === "both" ? (
              <span className="inline-flex items-center gap-1 font-medium text-amber-800">
                <Scale className="h-3 w-3" />
                Compare mode: CiteCheck AI vs Gemini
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

        {/* Fixes Found + Applied Callout Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {appliedFixesCount > 0 && (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/90 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
              <span>
                <strong>{appliedFixesCount}</strong>
                {flaggedCount > 0 ? ` of ${flaggedCount}` : ""} fixed ✓
              </span>
            </div>
          )}

          <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/80 bg-amber-50 px-3.5 py-1.5 text-xs font-medium text-amber-950">
            <Sparkles className="h-3.5 w-3.5 text-amber-600" />
            <span>
              <strong>{summary.fixes_found}</strong>{" "}
              {summary.fixes_found === 1 ? "verified fix" : "verified fixes"} ready
            </span>
          </div>
        </div>
      </div>

      {/* Proportional Distribution Strip */}
      {total > 0 && (
        <div
          className="mt-4 flex h-2 w-full overflow-hidden rounded-full bg-stone-100"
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

      {/* Filterable Verdict Tiles */}
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <button
          type="button"
          onClick={() => onFilterChange("ALL")}
          className={`flex flex-col items-start rounded-lg border px-3 py-2.5 text-left transition cursor-pointer ${
            activeFilter === "ALL"
              ? "border-[#171614] bg-[#171614] text-white"
              : "border-stone-200 bg-[#FAF9F6]/60 text-[#171614] hover:border-stone-300 hover:bg-stone-50"
          }`}
        >
          <span
            className={`text-[11px] font-medium ${
              activeFilter === "ALL"
                ? "text-stone-300 dark:text-stone-600"
                : "text-stone-500"
            }`}
          >
            All citations
          </span>
          <span className="mt-0.5 font-mono text-lg font-semibold leading-tight">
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
              className={`flex flex-col items-start rounded-lg border px-3 py-2.5 text-left transition cursor-pointer ${
                isActive
                  ? `${meta.tileActiveRing} ring-2`
                  : "border-stone-200 bg-white hover:border-stone-300 hover:bg-stone-50/70"
              }`}
            >
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-stone-600">
                <span className={`h-2 w-2 rounded-full ${meta.dotColor}`} />
                {meta.shortTitle}
              </span>
              <span className="mt-0.5 font-mono text-lg font-semibold leading-tight text-[#171614]">
                {count}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
