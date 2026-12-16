import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentUser } from "@/lib/services/auth-service";
import { createClient } from "@/lib/supabase/server";
import { handleAuthVerificationCallback } from "./verify-callback";

vi.mock("@/lib/services/auth-service", () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

const verifyOtp = vi.fn();
const exchangeCodeForSession = vi.fn();
const signOut = vi.fn();

describe("handleAuthVerificationCallback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(createClient).mockResolvedValue({
      auth: {
        verifyOtp,
        exchangeCodeForSession,
        signOut,
      },
    } as never);
    vi.mocked(getCurrentUser).mockResolvedValue({
      data: {
        id: "user-1",
        email: "member@usc.edu.ph",
        profile_name: "Member",
        usc_id: null,
        role: "member",
        affiliation: "student",
        created_at: "2026-12-14T00:00:00.000Z",
      },
      error: null,
    });
  });

  it("verifies token_hash cross-device links and redirects to /home?verified=1", async () => {
    verifyOtp.mockResolvedValue({ error: null });
    const req = new NextRequest(
      "http://localhost:3000/auth/confirm?token_hash=hash-123&type=email&next=//evil.example",
    );

    const res = await handleAuthVerificationCallback(req);

    expect(verifyOtp).toHaveBeenCalledWith({
      token_hash: "hash-123",
      type: "email",
    });
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/home?verified=1",
    );
  });

  it("supports PKCE code fallback via exchangeCodeForSession", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const req = new NextRequest(
      "http://localhost:3000/auth/callback?code=pkce-code-123",
    );

    const res = await handleAuthVerificationCallback(req);

    expect(exchangeCodeForSession).toHaveBeenCalledWith("pkce-code-123");
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/home?verified=1",
    );
  });

  it("redirects deactivated users to login?reason=account-deactivated", async () => {
    verifyOtp.mockResolvedValue({ error: null });
    vi.mocked(getCurrentUser).mockResolvedValue({
      data: null,
      error: {
        code: "ACCOUNT_DEACTIVATED",
        message: "Deactivated",
      },
    });
    const req = new NextRequest(
      "http://localhost:3000/auth/confirm?token_hash=hash-123&type=signup",
    );

    const res = await handleAuthVerificationCallback(req);

    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/login?reason=account-deactivated",
    );
  });

  it("redirects invalid or expired links to /verify-error", async () => {
    verifyOtp.mockResolvedValue({ error: { message: "Token expired" } });
    const req = new NextRequest(
      "http://localhost:3000/auth/confirm?token_hash=old-hash&type=email",
    );

    const res = await handleAuthVerificationCallback(req);

    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/verify-error?reason=expired_or_invalid",
    );
  });
});
