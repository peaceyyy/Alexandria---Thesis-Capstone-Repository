const MAX_SLUG_LENGTH = 200;

/**
 * Turns a study title into a short, URL-safe ASCII slug.
 * Returns an empty string if the title contains no usable alphanumeric text.
 */
export function slugifyThesisTitle(title: string | null | undefined): string {
  if (!title) return "";

  const normalized = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (normalized.length <= MAX_SLUG_LENGTH) {
    return normalized;
  }

  const truncated = normalized.slice(0, MAX_SLUG_LENGTH);
  const lastHyphen = truncated.lastIndexOf("-");
  return (lastHyphen > 20 ? truncated.slice(0, lastHyphen) : truncated).replace(
    /-+$/,
    "",
  );
}

/**
 * Builds an ID-plus-slug path such as `/school/theses/42-my-study-title`.
 * Falls back to `/school/theses/42` if the title yields an empty slug.
 */
export function buildThesisPath(
  basePath: string,
  id: number,
  title?: string | null,
): string {
  const normalizedBase = basePath.replace(/\/+$/, "");
  const slug = slugifyThesisTitle(title);
  return slug ? `${normalizedBase}/${id}-${slug}` : `${normalizedBase}/${id}`;
}

/**
 * Parses a positive safe integer ID from either `"42"` or `"42-my-study-title"`.
 * Rejects malformed values such as `"42abc"`, `"0-foo"`, or `"-5"`.
 */
export function parseThesisIdParam(value: string): number | null {
  const match = /^([1-9]\d*)(?:-.*)?$/.exec(value);
  if (!match) return null;

  const parsed = Number(match[1]);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
