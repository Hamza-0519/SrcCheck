import type { JudgeMode, VerdictLabel } from "../types/api";

export type FeedbackTargetType =
  | "verdict"
  | "reword"
  | "alternative_source"
  | "reword_copied"
  | "reference_copied"
  | "reword_applied"
  | "source_swapped";

export type FeedbackVote = "up" | "down" | "used";

export interface FeedbackEntry {
  id: string;
  timestamp: string;
  document_id: string;
  sentence_id: string;
  target_type: FeedbackTargetType;
  target_key: string;
  target_label: string;
  vote: FeedbackVote;
  verdict_label: VerdictLabel;
  judge: JudgeMode;
}

const STORAGE_KEY = "citecheck_feedback_v1";

export function loadFeedbackEntries(): FeedbackEntry[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FeedbackEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveFeedbackEntries(entries: FeedbackEntry[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

/**
 * Records or updates a 👍/👎 vote for a given (document_id, target_key),
 * or appends a copy/usage event ("used").
 */
export function recordFeedback(
  entries: FeedbackEntry[],
  input: Omit<FeedbackEntry, "id" | "timestamp">
): FeedbackEntry[] {
  const now = new Date().toISOString();

  if (input.vote === "used") {
    const next: FeedbackEntry[] = [
      ...entries,
      {
        ...input,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: now,
      },
    ];
    saveFeedbackEntries(next);
    return next;
  }

  // Toggle off if clicking the same vote again; otherwise upsert
  const existingIndex = entries.findIndex(
    (e) =>
      e.document_id === input.document_id &&
      e.target_key === input.target_key &&
      e.vote !== "used"
  );

  let next: FeedbackEntry[];
  if (existingIndex >= 0) {
    if (entries[existingIndex].vote === input.vote) {
      next = entries.filter((_, idx) => idx !== existingIndex);
    } else {
      next = entries.map((e, idx) =>
        idx === existingIndex ? { ...e, vote: input.vote, timestamp: now } : e
      );
    }
  } else {
    next = [
      ...entries,
      {
        ...input,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: now,
      },
    ];
  }

  saveFeedbackEntries(next);
  return next;
}

export function getVoteForTarget(
  entries: FeedbackEntry[],
  documentId: string,
  targetKey: string
): "up" | "down" | null {
  const found = entries.find(
    (e) =>
      e.document_id === documentId &&
      e.target_key === targetKey &&
      (e.vote === "up" || e.vote === "down")
  );
  return found && (found.vote === "up" || found.vote === "down")
    ? found.vote
    : null;
}

export function summarizeFeedback(entries: FeedbackEntry[]) {
  let thumbsUp = 0;
  let thumbsDown = 0;
  let fixesUsed = 0;

  for (const e of entries) {
    if (e.vote === "up") thumbsUp += 1;
    else if (e.vote === "down") thumbsDown += 1;
    else if (e.vote === "used") fixesUsed += 1;
  }

  return {
    total: entries.length,
    thumbsUp,
    thumbsDown,
    fixesUsed,
  };
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportFeedbackCsv(entries: FeedbackEntry[]): void {
  const headers = [
    "timestamp",
    "document_id",
    "sentence_id",
    "target_type",
    "target_label",
    "vote",
    "verdict_label",
    "judge",
  ];

  const rows = entries.map((e) =>
    [
      e.timestamp,
      e.document_id,
      e.sentence_id,
      e.target_type,
      e.target_label,
      e.vote,
      e.verdict_label,
      e.judge,
    ]
      .map(escapeCsvCell)
      .join(",")
  );

  const csv = [headers.join(","), ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `citecheck_feedback_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
