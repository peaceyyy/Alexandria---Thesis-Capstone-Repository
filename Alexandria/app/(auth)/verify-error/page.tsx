import type { Metadata } from "next";
import { AuthShell } from "../_components/auth-shell";
import { VerifyEmailPanel } from "../_components/verify-email-panel";

export const metadata: Metadata = { title: "Verification Error" };

export default async function VerifyErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string | string[] }>;
}) {
  const params = await searchParams;
  const reason = Array.isArray(params.reason) ? params.reason[0] : params.reason;

  return (
    <AuthShell>
      <VerifyEmailPanel mode="error" reason={reason ?? ""} />
    </AuthShell>
  );
}
