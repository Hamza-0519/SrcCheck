import { CheckCircle2, Lock, Scale, Zap } from "lucide-react";
import type { Verdict } from "../types/api";
import { VERDICT_META } from "../utils/verdictMeta";

interface CompareVerdictViewProps {
  llmVerdict: Verdict;
  nliVerdict: Verdict;
}

function JudgeMiniCard({
  title,
  subtitle,
  icon: Icon,
  verdict,
}: {
  title: string;
  subtitle: string;
  icon: typeof Zap;
  verdict: Verdict;
}) {
  const meta = VERDICT_META[verdict.label];
  const confPct = Math.round((verdict.confidence ?? 0) * 100);

  return (
    <div className="rounded-lg border border-stone-200/90 bg-[#FAF9F6]/80 p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-1">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#171614]">
          <Icon className="h-3.5 w-3.5 text-stone-600" />
          {title}
        </span>
        <span className="font-mono text-[10px] text-stone-400">{subtitle}</span>
      </div>

      <div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeBg} ${meta.badgeText} ${meta.badgeBorder}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${meta.dotColor}`} />
          {meta.shortTitle}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-stone-200/80">
          <div
            style={{ width: `${confPct}%` }}
            className={`h-full rounded-full ${meta.barColor}`}
          />
        </div>
        <span className="font-mono text-[10px] font-medium text-stone-500">
          {confPct}%
        </span>
      </div>

      <p className="text-[11.5px] leading-relaxed text-stone-600">
        {verdict.explanation}
      </p>
    </div>
  );
}

export function CompareVerdictView({
  llmVerdict,
  nliVerdict,
}: CompareVerdictViewProps) {
  const agree = llmVerdict.label === nliVerdict.label;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
          <Scale className="h-3.5 w-3.5" />
          Judge comparison
        </span>

        {agree ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10.5px] font-medium text-emerald-800">
            <CheckCircle2 className="h-3 w-3" />
            Both judges agree
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10.5px] font-medium text-amber-900">
            Judges differ
          </span>
        )}
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <JudgeMiniCard
          title="CiteCheck AI"
          subtitle="Private · 100% Local"
          icon={Lock}
          verdict={nliVerdict}
        />
        <JudgeMiniCard
          title="ILMU (Cloud)"
          subtitle="ILMU Cloud LLM"
          icon={Zap}
          verdict={llmVerdict}
        />
      </div>
    </div>
  );
}
