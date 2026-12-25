/**
 * Builds a clean abstract preview string capped at maxLength characters.
 * Breaks on a word boundary when possible and appends an ellipsis if truncated.
 */
export function truncateAbstractPreview(
  abstract: string | null | undefined,
  maxLength = 400,
): string {
  const normalized = abstract?.replace(/\s+/g, " ").trim() ?? "";
  if (normalized.length <= maxLength) return normalized;

  const sliced = normalized.slice(0, maxLength).trimEnd();
  const lastSpace = sliced.lastIndexOf(" ");
  const boundary =
    lastSpace > maxLength * 0.6 ? sliced.slice(0, lastSpace) : sliced;

  return `${boundary.replace(/[,;:.\-–—\s]+$/, "")}…`;
}
