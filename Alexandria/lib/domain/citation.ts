import type { StudyType, ThesisAuthor } from "@/lib/services/types";

export type Apa7CitationInput = {
  title: string;
  authors: Pick<
    ThesisAuthor,
    "display_name" | "contribution_role" | "sort_order"
  >[];
  year: number | null | undefined;
  study_type?: StudyType;
  publication_link?: string | null;
};

export type Apa7CitationResult = {
  plainText: string;
  html: string;
};

const INSTITUTION_NAME = "University of San Carlos";
const REPOSITORY_NAME = "Alexandria — DCISM Thesis Repository";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function toInitials(nameParts: string[]): string {
  return nameParts
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      // Preserve hyphenated given names like "Jean-Luc" -> "J.-L."
      return part
        .split("-")
        .filter(Boolean)
        .map((segment) => `${segment[0].toUpperCase()}.`)
        .join("-");
    })
    .join(" ");
}

/** Converts a display name into APA 7th "Last, F. M." format. */
export function formatApa7AuthorName(rawName: string): string {
  const trimmed = rawName.trim().replace(/\s+/g, " ");
  if (!trimmed) return "";

  if (trimmed.includes(",")) {
    const [lastPart, givenPart = ""] = trimmed.split(",", 2);
    const last = lastPart.trim();
    const initials = toInitials(givenPart.split(" "));
    return initials ? `${last}, ${initials}` : last;
  }

  const parts = trimmed.split(" ");
  if (parts.length === 1) return parts[0];

  const last = parts[parts.length - 1];
  const initials = toInitials(parts.slice(0, -1));
  return initials ? `${last}, ${initials}` : last;
}

/** Formats author entries per APA 7th rules (up to 20 authors, then ellipsis). */
function formatApa7Authors(
  authors: Apa7CitationInput["authors"],
): string {
  const sorted = authors
    .filter((entry) => entry.contribution_role === "author")
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => {
      const orderA = a.entry.sort_order ?? Number.MAX_SAFE_INTEGER;
      const orderB = b.entry.sort_order ?? Number.MAX_SAFE_INTEGER;
      return orderA === orderB ? a.index - b.index : orderA - orderB;
    })
    .map(({ entry }) => formatApa7AuthorName(entry.display_name))
    .filter(Boolean);

  if (sorted.length === 0) return "";
  if (sorted.length === 1) return sorted[0];
  if (sorted.length === 2) return `${sorted[0]}, & ${sorted[1]}`;
  if (sorted.length <= 20) {
    return `${sorted.slice(0, -1).join(", ")}, & ${sorted[sorted.length - 1]}`;
  }
  return `${sorted.slice(0, 19).join(", ")}, . . . ${sorted[sorted.length - 1]}`;
}

export function normalizeCitationUrl(url: string | null | undefined): string {
  const trimmed = url?.trim() ?? "";
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/**
 * Formats an APA 7th edition reference for a thesis or capstone stored in an
 * institutional repository, returning both plain text and rich HTML (with an
 * italicized title for Word, Google Docs, and Notion paste fidelity).
 */
export function formatApa7Citation(
  input: Apa7CitationInput,
  options?: { url?: string | null },
): Apa7CitationResult {
  const authorText = formatApa7Authors(input.authors);
  const yearText =
    typeof input.year === "number" && Number.isFinite(input.year) && input.year > 0
      ? String(input.year)
      : "n.d.";

  const cleanTitle = input.title.trim().replace(/[.]+$/, "");
  const studyLabel =
    input.study_type === "capstone"
      ? "Capstone project"
      : "Undergraduate thesis";
  const bracketedType = `[${studyLabel}, ${INSTITUTION_NAME}]`;
  const url = normalizeCitationUrl(options?.url ?? input.publication_link);
  const urlSuffix = url ? ` ${url}` : "";

  const plainText = authorText
    ? `${authorText} (${yearText}). ${cleanTitle} ${bracketedType}. ${REPOSITORY_NAME}.${urlSuffix}`
    : `${cleanTitle} ${bracketedType}. (${yearText}). ${REPOSITORY_NAME}.${urlSuffix}`;

  const safeTitle = `<em>${escapeHtml(cleanTitle)}</em>`;
  const safeType = escapeHtml(bracketedType);
  const safeRepo = escapeHtml(REPOSITORY_NAME);
  const safeUrl = url ? ` <a href="${escapeHtml(url)}">${escapeHtml(url)}</a>` : "";

  const html = authorText
    ? `${escapeHtml(authorText)} (${escapeHtml(yearText)}). ${safeTitle} ${safeType}. ${safeRepo}.${safeUrl}`
    : `${safeTitle} ${safeType}. (${escapeHtml(yearText)}). ${safeRepo}.${safeUrl}`;

  return { plainText, html };
}
