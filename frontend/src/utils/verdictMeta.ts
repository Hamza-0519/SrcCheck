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
    dotColor: "bg-emerald-600",
    barColor: "bg-emerald-600",
    badgeBg: "bg-emerald-50",
    badgeText: "text-emerald-800",
    badgeBorder: "border-emerald-200",
    highlightBg: "bg-emerald-100/75 hover:bg-emerald-100",
    highlightBorder: "border-emerald-500",
    tileActiveRing: "ring-emerald-600/30 border-emerald-600 bg-emerald-50/70",
  },
  OVERSTATES: {
    label: "OVERSTATES",
    shortTitle: "Overstates",
    description: "Claim is stronger than what the paper actually found.",
    dotColor: "bg-amber-500",
    barColor: "bg-amber-500",
    badgeBg: "bg-amber-50",
    badgeText: "text-amber-900",
    badgeBorder: "border-amber-200",
    highlightBg: "bg-amber-100/80 hover:bg-amber-100",
    highlightBorder: "border-amber-500",
    tileActiveRing: "ring-amber-500/30 border-amber-500 bg-amber-50/80",
  },
  CONTRADICTS: {
    label: "CONTRADICTS",
    shortTitle: "Contradicts",
    description: "Paper reports the opposite or finds no effect.",
    dotColor: "bg-red-600",
    barColor: "bg-red-600",
    badgeBg: "bg-red-50",
    badgeText: "text-red-800",
    badgeBorder: "border-red-200",
    highlightBg: "bg-red-100/80 hover:bg-red-100",
    highlightBorder: "border-red-500",
    tileActiveRing: "ring-red-600/30 border-red-600 bg-red-50/70",
  },
  NOT_MENTIONED: {
    label: "NOT_MENTIONED",
    shortTitle: "Not mentioned",
    description: "Cited source does not address this claim.",
    dotColor: "bg-stone-500",
    barColor: "bg-stone-400",
    badgeBg: "bg-stone-100",
    badgeText: "text-stone-700",
    badgeBorder: "border-stone-300",
    highlightBg: "bg-stone-200/75 hover:bg-stone-200",
    highlightBorder: "border-stone-500",
    tileActiveRing: "ring-stone-500/30 border-stone-600 bg-stone-100",
  },
  CANT_TELL: {
    label: "CANT_TELL",
    shortTitle: "Can't tell",
    description: "Not enough text available (e.g. short paywalled abstract).",
    dotColor: "bg-sky-600",
    barColor: "bg-sky-500",
    badgeBg: "bg-sky-50",
    badgeText: "text-sky-800",
    badgeBorder: "border-sky-200",
    highlightBg: "bg-sky-100/70 hover:bg-sky-100",
    highlightBorder: "border-sky-500",
    tileActiveRing: "ring-sky-600/30 border-sky-600 bg-sky-50/70",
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
