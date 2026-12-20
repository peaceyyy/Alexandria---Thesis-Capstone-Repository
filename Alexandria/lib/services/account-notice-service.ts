import "server-only";

import {
  getDeactivationNoticeCategory,
  type DeactivationNoticeCategory,
} from "../auth/deactivation-reasons";
import type { AccountNoticeDeliveryStatus } from "./types";

export type DeactivationNoticeInput = {
  recipientEmail: string;
  recipientName: string;
  category: DeactivationNoticeCategory;
  userNotice?: string;
};

export type AccountNoticeDeliveryResult = {
  status: AccountNoticeDeliveryStatus;
  message: string;
};

/**
 * Transactional email delivery from Next.js requires a verified sending domain
 * and API/SMTP credentials (separate from Supabase Auth's built-in email templates).
 */
export function isAccountNoticeDeliveryEnabled(): boolean {
  return Boolean(
    process.env.RESEND_API_KEY?.trim() &&
      process.env.ACCOUNT_NOTICE_FROM_EMAIL?.trim(),
  );
}

export function buildDeactivationNoticeEmail(input: DeactivationNoticeInput) {
  const category = getDeactivationNoticeCategory(input.category);
  const cleanName = input.recipientName.trim() || "Alexandria member";
  const cleanNote = input.userNotice?.trim();

  const lines = [
    `Hello ${cleanName},`,
    "",
    category.userMessage,
    ...(cleanNote ? ["", `Additional details: ${cleanNote}`] : []),
    "",
    "If you believe this was done in error or need your access restored, please contact a DCISM repository administrator.",
  ];

  return {
    to: input.recipientEmail,
    subject: "Alexandria account deactivation notice",
    text: lines.join("\n"),
  };
}

/**
 * Best-effort account deactivation email dispatcher.
 * Never receives or sends the internal admin audit reason (`deactivation_reason`).
 */
export async function sendDeactivationNotice(
  input: DeactivationNoticeInput,
): Promise<AccountNoticeDeliveryResult> {
  if (!isAccountNoticeDeliveryEnabled()) {
    return {
      status: "not_configured",
      message:
        "Deactivation email delivery is not configured yet (domain/SMTP pending).",
    };
  }

  // TODO(smtp-domain): Wire Resend HTTP API or verified SMTP relay here using
  // `buildDeactivationNoticeEmail(input)` once the DCISM sending domain is verified.
  void buildDeactivationNoticeEmail(input);

  return {
    status: "not_configured",
    message:
      "Deactivation email transport is not wired yet (domain/SMTP pending).",
  };
}
