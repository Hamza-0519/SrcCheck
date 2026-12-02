import type { Paper } from "../types/api";

export type ReferenceStyle = "APA" | "IEEE";

function formatAuthorsApa(authors: string[]): string {
  if (!authors || authors.length === 0) return "Unknown author";
  if (authors.length === 1) return authors[0];
  if (authors.length === 2) return `${authors[0]}, & ${authors[1]}`;
  if (authors.length <= 5) {
    return `${authors.slice(0, -1).join(", ")}, & ${authors[authors.length - 1]}`;
  }
  return `${authors[0]} et al.`;
}

function formatAuthorsIeee(authors: string[]): string {
  if (!authors || authors.length === 0) return "Unknown author";
  if (authors.length === 1) return authors[0];
  if (authors.length === 2) return `${authors[0]} and ${authors[1]}`;
  return `${authors.slice(0, -1).join(", ")}, and ${authors[authors.length - 1]}`;
}

/**
 * Formats a Section 5.2 Paper object into a ready-to-copy APA 7th or IEEE reference.
 * Handles missing optional fields (year, venue, doi, open_access_url) gracefully.
 */
export function formatPaperReference(
  paper: Paper,
  style: ReferenceStyle = "APA",
  ieeeIndex = 1
): string {
  const title = paper.title?.trim() || "Untitled paper";
  const year = paper.year ? String(paper.year) : "n.d.";
  const venue = paper.venue?.trim();
  const link = paper.doi
    ? `https://doi.org/${paper.doi}`
    : paper.open_access_url || null;

  if (style === "IEEE") {
    const authors = formatAuthorsIeee(paper.authors);
    const parts = [`[${ieeeIndex}] ${authors}, "${title},"`];
    if (venue) parts.push(`${venue},`);
    parts.push(`${year}.`);
    if (link) parts.push(`Available: ${link}`);
    return parts.join(" ");
  }

  // APA 7th style
  const authors = formatAuthorsApa(paper.authors);
  const parts = [`${authors} (${year}). ${title}.`];
  if (venue) parts.push(`${venue}.`);
  if (link) parts.push(link);
  return parts.join(" ");
}
