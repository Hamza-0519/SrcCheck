import type { CheckResultItem, Paper } from "../types/api";
import { formatPaperReference, type ReferenceStyle } from "./formatReference";

export interface AppliedFix {
  sentenceId: string;
  type: "reword" | "swap_source";
  originalSentence: string;
  updatedSentence: string;
  newMarker?: string;
  newReferenceFormatted?: string;
  newPaperTitle?: string;
  oldReferenceRaw?: string | null;
  refStyle?: ReferenceStyle;
}

const REF_HEADING_REGEX =
  /^\s*(references|reference list|bibliography|works cited)\s*:?\s*$/i;

function extractSurname(author: string): string {
  const trimmed = author.trim();
  if (!trimmed) return "Author";
  // "Lee, J." -> "Lee"
  if (trimmed.includes(",")) {
    return trimmed.split(",")[0].trim();
  }
  // "J. Lee" or "Ethan Kross" -> "Lee" / "Kross"
  const parts = trimmed.split(/\s+/);
  return parts[parts.length - 1] || trimmed;
}

/**
 * Builds an in-text citation marker matching the student's existing style
 * (parenthetical APA, narrative APA, or IEEE).
 */
export function buildInlineCitationMarker(
  paper: Paper,
  originalMarker: string,
  style: ReferenceStyle
): string {
  const year = paper.year ? String(paper.year) : "n.d.";
  const authors = paper.authors ?? [];
  const surnames = authors.map(extractSurname);

  let authorText = "Unknown";
  if (surnames.length === 1) {
    authorText = surnames[0];
  } else if (surnames.length === 2) {
    authorText = `${surnames[0]} & ${surnames[1]}`;
  } else if (surnames.length >= 3) {
    authorText = `${surnames[0]} et al.`;
  }

  const trimmedOriginal = originalMarker.trim();

  // IEEE numeric citation like [3]
  if (style === "IEEE" && /^\[.+\]$/.test(trimmedOriginal)) {
    return trimmedOriginal;
  }

  // Narrative APA like "Kross et al. (2013)" or "Lee (2021)"
  if (!trimmedOriginal.startsWith("(") && /\(\d{4}[a-z]?\)$/.test(trimmedOriginal)) {
    const narrativeAuthors =
      surnames.length === 2 ? `${surnames[0]} and ${surnames[1]}` : authorText;
    return `${narrativeAuthors} (${year})`;
  }

  // Default: parenthetical APA "(Rahman & Lim, 2022)"
  return `(${authorText}, ${year})`;
}

/**
 * Swaps the old citation marker in a sentence with the new paper's marker.
 */
export function swapCitationInSentence(
  sentence: string,
  oldMarker: string,
  newMarker: string
): string {
  if (oldMarker && sentence.includes(oldMarker)) {
    return sentence.replace(oldMarker, newMarker);
  }
  // Fallback: insert before trailing punctuation
  const trimmed = sentence.trim();
  if (/[.!?]$/.test(trimmed)) {
    return `${trimmed.slice(0, -1)} ${newMarker}${trimmed.slice(-1)}`;
  }
  return `${trimmed} ${newMarker}`;
}

export function createSourceSwapFix(
  item: CheckResultItem,
  paper: Paper,
  refStyle: ReferenceStyle,
  ieeeIndex = 1
): AppliedFix {
  const newMarker = buildInlineCitationMarker(
    paper,
    item.cited_sentence.citation_marker,
    refStyle
  );
  const updatedSentence = swapCitationInSentence(
    item.cited_sentence.sentence,
    item.cited_sentence.citation_marker,
    newMarker
  );
  const newReferenceFormatted = formatPaperReference(paper, refStyle, ieeeIndex);

  return {
    sentenceId: item.cited_sentence.sentence_id,
    type: "swap_source",
    originalSentence: item.cited_sentence.sentence,
    updatedSentence,
    newMarker,
    newReferenceFormatted,
    newPaperTitle: paper.title,
    oldReferenceRaw: item.cited_sentence.reference_raw,
    refStyle,
  };
}

/**
 * Computes which references were added and which old references are no longer
 * cited anywhere in the document after applying fixes.
 */
export function computeReferenceChanges(
  results: CheckResultItem[],
  appliedFixes: Record<string, AppliedFix>
): {
  addedReferences: string[];
  replacedReferences: Set<string>;
} {
  const addedSet = new Set<string>();
  const swappedOldRefs = new Set<string>();
  const stillUsedRefs = new Set<string>();

  for (const item of results) {
    const sid = item.cited_sentence.sentence_id;
    const rawRef = item.cited_sentence.reference_raw;
    const fix = appliedFixes[sid];

    if (fix?.type === "swap_source") {
      if (fix.newReferenceFormatted) {
        addedSet.add(fix.newReferenceFormatted);
      }
      if (rawRef) {
        swappedOldRefs.add(rawRef);
      }
    } else if (rawRef) {
      stillUsedRefs.add(rawRef);
    }
  }

  const replacedReferences = new Set<string>();
  for (const ref of swappedOldRefs) {
    if (!stillUsedRefs.has(ref)) {
      replacedReferences.add(ref);
    }
  }

  return {
    addedReferences: Array.from(addedSet),
    replacedReferences,
  };
}

export function matchesReferenceLine(line: string, referenceRaw: string): boolean {
  const normLine = line.trim().toLowerCase();
  const normRef = referenceRaw.trim().toLowerCase();
  if (!normLine || !normRef) return false;
  if (normLine === normRef) return true;
  if (normLine.length < 20 || normRef.length < 20) return false;
  return (
    normLine.includes(normRef.slice(0, 36)) ||
    normRef.includes(normLine.slice(0, 36))
  );
}

function replaceSentenceFlexible(
  bodyText: string,
  originalSentence: string,
  updatedSentence: string
): string {
  const trimmed = originalSentence.trim();
  if (!trimmed) return bodyText;
  if (bodyText.includes(trimmed)) {
    return bodyText.replace(trimmed, updatedSentence);
  }
  const escaped = trimmed
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s+");
  try {
    return bodyText.replace(new RegExp(escaped), updatedSentence);
  } catch {
    return bodyText;
  }
}

/**
 * Builds the full revised essay text (updated body + updated References list)
 * ready to copy or download.
 */
export function buildRevisedDocumentText(
  rawText: string,
  results: CheckResultItem[],
  appliedFixes: Record<string, AppliedFix>
): string {
  const { addedReferences, replacedReferences } = computeReferenceChanges(
    results,
    appliedFixes
  );

  // Case 1: We have the pasted essay text
  if (rawText.trim()) {
    const lines = rawText.split(/\r?\n/);
    const refIndex = lines.findIndex((line) => REF_HEADING_REGEX.test(line));

    let bodyText =
      refIndex === -1 ? rawText : lines.slice(0, refIndex).join("\n");
    const refHeading = refIndex === -1 ? "References" : lines[refIndex].trim();
    const existingRefLines =
      refIndex === -1
        ? []
        : lines
            .slice(refIndex + 1)
            .map((l) => l.trim())
            .filter(Boolean);

    // Replace each applied sentence in the body (whitespace-tolerant)
    for (const fix of Object.values(appliedFixes)) {
      if (fix.originalSentence) {
        bodyText = replaceSentenceFlexible(
          bodyText,
          fix.originalSentence,
          fix.updatedSentence
        );
      }
    }

    // Filter out fully replaced references and append newly added ones
    const keptRefs = existingRefLines.filter(
      (line) =>
        !Array.from(replacedReferences).some((oldRef) =>
          matchesReferenceLine(line, oldRef)
        )
    );

    const finalRefs = [...keptRefs];
    for (const added of addedReferences) {
      if (!finalRefs.some((r) => matchesReferenceLine(r, added))) {
        finalRefs.push(added);
      }
    }

    if (finalRefs.length === 0) {
      return bodyText.trim();
    }

    return `${bodyText.trim()}\n\n${refHeading}\n\n${finalRefs.join("\n\n")}\n`;
  }

  // Case 2: Uploaded file (reconstruct from results grouped by paragraph_index)
  const groups = new Map<number, string[]>();
  const refSet = new Set<string>();

  for (const item of results) {
    const pIdx = item.cited_sentence.paragraph_index ?? 0;
    const fix = appliedFixes[item.cited_sentence.sentence_id];
    const sentence = fix ? fix.updatedSentence : item.cited_sentence.sentence;
    const existing = groups.get(pIdx) ?? [];
    existing.push(sentence);
    groups.set(pIdx, existing);

    if (fix?.type === "swap_source" && fix.newReferenceFormatted) {
      refSet.add(fix.newReferenceFormatted);
    } else if (item.cited_sentence.reference_raw) {
      refSet.add(item.cited_sentence.reference_raw);
    }
  }

  const body = Array.from(groups.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, sentences]) => sentences.join(" "))
    .join("\n\n");

  const refs = Array.from(refSet);
  if (refs.length === 0) return body;
  return `${body}\n\nReferences\n\n${refs.join("\n\n")}\n`;
}

export function downloadTextFile(content: string, filename: string): void {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
