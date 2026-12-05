/** Allow safe in-app return links only back to the repository browse route. */
export function getSafeReturnHref(value: string | string[] | undefined): string | null {
  const candidate = Array.isArray(value) ? value[0] : value;
  if (!candidate || !candidate.startsWith("/") || candidate.startsWith("//")) {
    return null;
  }

  const parsed = new URL(candidate, "https://alexandria.local");
  return parsed.pathname === "/home" ? `${parsed.pathname}${parsed.search}` : null;
}
