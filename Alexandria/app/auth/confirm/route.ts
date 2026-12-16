import type { NextRequest } from "next/server";
import { handleAuthVerificationCallback } from "@/lib/auth/verify-callback";

export async function GET(request: NextRequest) {
  return handleAuthVerificationCallback(request);
}
