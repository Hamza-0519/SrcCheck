import type { CheckResultItem, VerdictLabel } from "../types/api";

export interface VerdictStyle {
  label: VerdictLabel;
  shortTitle: string;
  description: string;
  dotColor: string;
  barColor: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  highlightBg: string;
  highlightBorder: string;
  tileActiveRing: string;
}

export const VERDICT_ORDER: VerdictLabel[] = [
  "SUPPORTS",
  "OVERSTATES",
  "CONTRADICTS",
  "NOT_MENTIONED",
  "CANT_TELL",
];

export const VERDICT_META: Record<VerdictLabel, VerdictStyle> = {
  SUPPORTS: {
    label: "SUPPORTS",
    shortTitle: "Supports",
    description: "Evidence backs the claim as written.",
    dotColor: "bg-emerald-600 dark:bg-emerald-400",
    barColor: "bg-emerald-600 dark:bg-emerald-500",
    badgeBg: "bg-emerald-50 dark:bg-emerald-950/80",
    badgeText: "text-emerald-800 dark:text-emerald-300",
    badgeBorder: "border-emerald-200 dark:border-emerald-800/80",
    highlightBg: "bg-emerald-100/75 hover:bg-emerald-100 dark:bg-emerald-950/65 dark:hover:bg-emerald-900/65",
    highlightBorder: "border-emerald-500 dark:border-emerald-400",
    tileActiveRing: "ring-emerald-600/30 border-emerald-600 bg-emerald-50/70 dark:ring-emerald-500/30 dark:border-emerald-500 dark:bg-emerald-950/60",
  },
  OVERSTATES: {
    label: "OVERSTATES",
    shortTitle: "Overstates",
    description: "Claim is stronger than what the paper actually found.",
    dotColor: "bg-amber-500 dark:bg-amber-400",
    barColor: "bg-amber-500 dark:bg-amber-400",
    badgeBg: "bg-amber-50 dark:bg-amber-950/80",
    badgeText: "text-amber-900 dark:text-amber-300",
    badgeBorder: "border-amber-200 dark:border-amber-800/80",
    highlightBg: "bg-amber-100/80 hover:bg-amber-100 dark:bg-amber-950/65 dark:hover:bg-amber-900/65",
    highlightBorder: "border-amber-500 dark:border-amber-400",
    tileActiveRing: "ring-amber-500/30 border-amber-500 bg-amber-50/80 dark:ring-amber-400/30 dark:border-amber-400 dark:bg-amber-950/60",
  },
  CONTRADICTS: {
    label: "CONTRADICTS",
    shortTitle: "Contradicts",
    description: "Paper reports the opposite or finds no effect.",
    dotColor: "bg-red-600 dark:bg-red-400",
    barColor: "bg-red-600 dark:bg-red-500",
    badgeBg: "bg-red-50 dark:bg-red-950/80",
    badgeText: "text-red-800 dark:text-red-300",
    badgeBorder: "border-red-200 dark:border-red-800/80",
    highlightBg: "bg-red-100/80 hover:bg-red-100 dark:bg-red-950/65 dark:hover:bg-red-900/65",
    highlightBorder: "border-red-500 dark:border-red-400",
    tileActiveRing: "ring-red-600/30 border-red-600 bg-red-50/70 dark:ring-red-500/30 dark:border-red-500 dark:bg-red-950/60",
  },
  NOT_MENTIONED: {
    label: "NOT_MENTIONED",
    shortTitle: "Not mentioned",
    description: "Cited source does not address this claim.",
    dotColor: "bg-stone-500 dark:bg-stone-400",
    barColor: "bg-stone-400 dark:bg-stone-500",
    badgeBg: "bg-stone-100 dark:bg-stone-800",
    badgeText: "text-stone-700 dark:text-stone-300",
    badgeBorder: "border-stone-300 dark:border-stone-700",
    highlightBg: "bg-stone-200/75 hover:bg-stone-200 dark:bg-stone-800/80 dark:hover:bg-stone-700/80",
    highlightBorder: "border-stone-500 dark:border-stone-400",
    tileActiveRing: "ring-stone-500/30 border-stone-600 bg-stone-100 dark:ring-stone-400/30 dark:border-stone-400 dark:bg-stone-800",
  },
  CANT_TELL: {
    label: "CANT_TELL",
    shortTitle: "Can't tell",
    description: "Not enough text available (e.g. short paywalled abstract).",
    dotColor: "bg-sky-600 dark:bg-sky-400",
    barColor: "bg-sky-500 dark:bg-sky-400",
    badgeBg: "bg-sky-50 dark:bg-sky-950/80",
    badgeText: "text-sky-800 dark:text-sky-300",
    badgeBorder: "border-sky-200 dark:border-sky-800/80",
    highlightBg: "bg-sky-100/70 hover:bg-sky-100 dark:bg-sky-950/65 dark:hover:bg-sky-900/65",
    highlightBorder: "border-sky-500 dark:border-sky-400",
    tileActiveRing: "ring-sky-600/30 border-sky-600 bg-sky-50/70 dark:ring-sky-400/30 dark:border-sky-400 dark:bg-sky-950/60",
  },
};

/** Section 3: A citation is flagged if CONTRADICTS, OVERSTATES, NOT_MENTIONED, or paper wasn't found. */
export function isFlaggedResult(item: CheckResultItem): boolean {
  if (!item.paper_match.matched) return true;
  return (
    item.verdict.label === "CONTRADICTS" ||
    item.verdict.label === "OVERSTATES" ||
    item.verdict.label === "NOT_MENTIONED"
  );
}
