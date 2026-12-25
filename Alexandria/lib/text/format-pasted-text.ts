const ABBREVIATIONS = [
  "e.g.",
  "i.e.",
  "et al.",
  "etc.",
  "vs.",
  "cf.",
  "fig.",
  "eq.",
  "tab.",
  "sec.",
  "dr.",
  "prof.",
  "mr.",
  "mrs.",
  "ms.",
  "no.",
  "vol.",
  "pp.",
  "p.",
];

const LIST_MARKER_RE = /^\s*(?:[•●▪◦‣–—\-*]|\d+[.)])\s+/;
const STORED_BULLET_RE = /^•\s+/;

export interface NormalizeResult {
  text: string;
  rejoinedHyphens: number;
}

export interface CleanProseResult {
  text: string;
  changed: boolean;
  joinedBreaks: number;
  rejoinedHyphens: number;
}

export interface ParseBulletsResult {
  items: string[];
  mode: "list" | "prose";
  joinedLines: number;
  rejoinedHyphens: number;
}

/**
 * Normalizes line endings, invisible/non-breaking spaces copied from PDFs,
 * and end-of-line hyphenated word wraps (leaving in-line hyphens intact).
 */
export function normalizePdfText(input: string): NormalizeResult {
  let text = input.replace(/\r\n?/g, "\n");
  text = text.replace(/\u00A0/g, " ").replace(/[\u200B\uFEFF]/g, "");

  let rejoinedHyphens = 0;
  text = text.replace(/([A-Za-z])-\n[ \t]*([A-Za-z])/g, (_, first: string, second: string) => {
    rejoinedHyphens += 1;
    return first + second;
  });

  text = text
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trimEnd())
    .join("\n");

  return { text, rejoinedHyphens };
}

/**
 * Returns true if at least one line starts with a common PDF bullet or number marker.
 */
export function hasListMarkers(input: string): boolean {
  return input.split("\n").some((line) => LIST_MARKER_RE.test(line));
}

/**
 * Returns true when every non-empty line is already formatted with our canonical `• ` bullet prefix.
 */
export function hasBulletFormat(input: string): boolean {
  const lines = input
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length > 0 && lines.every((line) => STORED_BULLET_RE.test(line));
}

/**
 * Joins single soft line breaks inside paragraphs (common when pasting from
 * two-column conference PDFs) while preserving blank-line paragraph breaks.
 */
export function cleanPastedProse(input: string): CleanProseResult {
  const normalized = normalizePdfText(input);
  const paragraphs = normalized.text
    .trim()
    .split(/\n\s*\n+/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  let joinedBreaks = 0;
  const cleaned = paragraphs
    .map((paragraph) => {
      const lines = paragraph
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      if (lines.length > 1) {
        joinedBreaks += lines.length - 1;
      }
      return lines.join(" ").replace(/ {2,}/g, " ");
    })
    .join("\n\n");

  return {
    text: cleaned,
    changed: cleaned !== input,
    joinedBreaks,
    rejoinedHyphens: normalized.rejoinedHyphens,
  };
}

function protectAbbreviations(text: string): string {
  const placeholder = "\u0000";
  let output = text;

  for (const abbreviation of ABBREVIATIONS) {
    const escaped = abbreviation.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`\\b${escaped}`, "gi");
    output = output.replace(regex, (match) => match.replace(/\./g, placeholder));
  }

  // Protect decimals and version numbers such as 98.5% or v2.1.
  output = output.replace(/(\d)\.(\d)/g, `$1${placeholder}$2`);
  return output;
}

/**
 * Parses either an existing bulleted/numbered list (merging wrapped continuation lines)
 * or plain prose (splitting sentences while protecting common academic abbreviations)
 * into a clean array of strings without bullet prefixes.
 */
export function parseBulletItems(input: string): ParseBulletsResult {
  const normalized = normalizePdfText(input);
  const rawLines = normalized.text.split("\n");

  if (rawLines.some((line) => LIST_MARKER_RE.test(line))) {
    const items: string[] = [];
    let current: string | null = null;
    let joinedLines = 0;

    for (const rawLine of rawLines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      if (LIST_MARKER_RE.test(trimmed)) {
        if (current !== null) items.push(current);
        current = trimmed.replace(LIST_MARKER_RE, "").trim();
      } else if (current !== null) {
        current += ` ${trimmed}`;
        joinedLines += 1;
      } else {
        current = trimmed;
      }
    }

    if (current !== null) items.push(current);

    return {
      items,
      mode: "list",
      joinedLines,
      rejoinedHyphens: normalized.rejoinedHyphens,
    };
  }

  const prose = cleanPastedProse(input).text.replace(/\n+/g, " ");
  if (!prose) {
    return {
      items: [],
      mode: "prose",
      joinedLines: 0,
      rejoinedHyphens: normalized.rejoinedHyphens,
    };
  }

  const safe = protectAbbreviations(prose);
  const items = safe
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“‘(])/)
    .map((sentence) => sentence.replace(/\u0000/g, ".").trim())
    .filter(Boolean);

  return {
    items,
    mode: "prose",
    joinedLines: 0,
    rejoinedHyphens: normalized.rejoinedHyphens,
  };
}

export interface TextIssueSummary {
  singleLineBreaks: number;
  hyphenWraps: number;
  bulletLines: number;
  hasFixableBreaks: boolean;
  hasListMarkers: boolean;
}

/**
 * Counts fixable PDF copy-paste artifacts so the editor can show its
 * contextual formatting bar only when there is something worth fixing.
 */
export function inspectPastedText(input: string): TextIssueSummary {
  const normalized = input.replace(/\r\n?/g, "\n");
  const hyphenWraps = (normalized.match(/[A-Za-z]-\n[ \t]*[A-Za-z]/g) ?? []).length;
  const singleLineBreaks = (normalized.match(/(?<!\n)\n(?!\n)/g) ?? []).length;
  const bulletLines = normalized
    .split("\n")
    .filter((line) => LIST_MARKER_RE.test(line)).length;

  return {
    singleLineBreaks,
    hyphenWraps,
    bulletLines,
    hasFixableBreaks: singleLineBreaks > 0 || hyphenWraps > 0,
    hasListMarkers: bulletLines > 0,
  };
}

/**
 * Reads items from a string already stored with `• ` prefixes.
 */
export function parseStoredBullets(input: string): string[] {
  return input
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.replace(STORED_BULLET_RE, "").trim())
    .filter(Boolean);
}

/**
 * Serializes an array of bullet items back into a single human-readable DB string.
 */
export function serializeBulletItems(items: string[]): string {
  return items
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => `• ${item}`)
    .join("\n");
}
