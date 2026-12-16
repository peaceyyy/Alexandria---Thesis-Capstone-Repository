import type { Metadata } from "next";
import { AuthShell } from "../_components/auth-shell";
import { VerifyEmailPanel } from "../_components/verify-email-panel";

export const metadata: Metadata = { title: "Verify Email" };

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string | string[] }>;
}) {
  const params = await searchParams;
  const email = Array.isArray(params.email) ? params.email[0] : params.email;

  return (
    <AuthShell>
      <VerifyEmailPanel mode="pending" initialEmail={email ?? ""} />
    </AuthShell>
  );
}
