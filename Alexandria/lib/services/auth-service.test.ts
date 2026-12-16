import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import {
  login,
  registerMember,
  resendVerificationEmail,
} from "./auth-service";

const { mockHeaders } = vi.hoisted(() => ({
  mockHeaders: vi.fn(),
}));

vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react");
  return {
    ...actual,
    cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  };
});

vi.mock("next/headers", () => ({
  headers: mockHeaders,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

const signUp = vi.fn();
const resend = vi.fn();
const signInWithPassword = vi.fn();
const getUser = vi.fn();
const signOut = vi.fn();

describe("auth-service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockHeaders.mockResolvedValue(
      new Headers({
        host: "alexandria-staging.dcism.org",
        "x-forwarded-proto": "https",
      }),
    );
    vi.mocked(createClient).mockResolvedValue({
      auth: {
        signUp,
        resend,
        signInWithPassword,
        getUser,
        signOut,
      },
    } as never);
  });

  it("passes /auth/confirm emailRedirectTo and omits usc_id during signUp", async () => {
    signUp.mockResolvedValue({
      data: {
        user: { id: "user-1", identities: [{ id: "id-1" }] },
        session: null,
      },
      error: null,
    });

    const result = await registerMember({
      profile_name: "  Dr. Maria Santos ",
      email: "  MSantos@USC.EDU.PH ",
      affiliation: "professor",
      password: "Password1!",
    });

    expect(signUp).toHaveBeenCalledWith({
      email: "msantos@usc.edu.ph",
      password: "Password1!",
      options: {
        emailRedirectTo: "https://alexandria-staging.dcism.org/auth/confirm",
        data: {
          profile_name: "Dr. Maria Santos",
          display_name: "Dr. Maria Santos",
          affiliation: "professor",
        },
      },
    });
    expect(result).toEqual({
      data: {
        id: "user-1",
        email: "msantos@usc.edu.ph",
        requiresEmailVerification: true,
      },
      error: null,
    });
  });

  it("maps obfuscated empty-identities signUp responses to EMAIL_ALREADY_REGISTERED", async () => {
    signUp.mockResolvedValue({
      data: {
        user: { id: "user-1", identities: [] },
        session: null,
      },
      error: null,
    });

    const result = await registerMember({
      profile_name: "Existing User",
      email: "existing@usc.edu.ph",
      affiliation: "alumni",
      password: "Password1!",
    });

    expect(result.error?.code).toBe("EMAIL_ALREADY_REGISTERED");
  });

  it("resends signup verification emails targeting /auth/confirm", async () => {
    resend.mockResolvedValue({ error: null });

    const result = await resendVerificationEmail("Alumni@USC.EDU.PH");

    expect(resend).toHaveBeenCalledWith({
      type: "signup",
      email: "alumni@usc.edu.ph",
      options: {
        emailRedirectTo: "https://alexandria-staging.dcism.org/auth/confirm",
      },
    });
    expect(result).toEqual({
      data: { email: "alumni@usc.edu.ph" },
      error: null,
    });
  });

  it("maps email_not_confirmed on login to EMAIL_NOT_CONFIRMED", async () => {
    signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: { code: "email_not_confirmed", message: "Email not confirmed" },
    });

    const result = await login("student@usc.edu.ph", "Password1!");

    expect(result.error?.code).toBe("EMAIL_NOT_CONFIRMED");
  });
});
