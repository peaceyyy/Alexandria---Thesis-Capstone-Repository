/** Build a safe attachment/inline PDF filename from a thesis title. */
export function safePdfName(title: string) {
  const normalizedTitle = title
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 100);

  return `${normalizedTitle || "thesis"}.pdf`;
}
