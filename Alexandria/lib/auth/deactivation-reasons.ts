export const DEACTIVATION_NOTICE_CATEGORIES = [
  {
    id: "policy_violation",
    label: "Policy or repository guideline violation",
    userMessage:
      "Your Alexandria account was deactivated due to a repository policy or guideline violation.",
  },
  {
    id: "duplicate_account",
    label: "Duplicate or unauthorized account",
    userMessage:
      "Your Alexandria account was deactivated because it is a duplicate or unauthorized account.",
  },
  {
    id: "affiliation_ended",
    label: "No longer affiliated with DCISM / USC",
    userMessage:
      "Your Alexandria account was deactivated because your active USC or DCISM affiliation ended.",
  },
  {
    id: "administrative_hold",
    label: "Administrative hold (pending review)",
    userMessage:
      "Your Alexandria account has been placed on an administrative hold pending review.",
  },
  {
    id: "other",
    label: "Other administrative reason",
    userMessage:
      "Your Alexandria account was deactivated by a repository administrator.",
  },
] as const;

export type DeactivationNoticeCategory =
  (typeof DEACTIVATION_NOTICE_CATEGORIES)[number]["id"];

const CATEGORY_MAP = new Map<
  string,
  (typeof DEACTIVATION_NOTICE_CATEGORIES)[number]
>(DEACTIVATION_NOTICE_CATEGORIES.map((item) => [item.id, item]));

export function isDeactivationNoticeCategory(
  value: string,
): value is DeactivationNoticeCategory {
  return CATEGORY_MAP.has(value);
}

export function getDeactivationNoticeCategory(
  id: DeactivationNoticeCategory,
) {
  return CATEGORY_MAP.get(id) ?? DEACTIVATION_NOTICE_CATEGORIES[4];
}
