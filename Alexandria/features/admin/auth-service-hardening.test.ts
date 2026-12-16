import { beforeEach, describe, expect, it, vi } from "vitest";
import { validateRegistrationInput } from "@/lib/auth/auth-validation";
import {
  getCurrentUser,
  login,
  registerMember,
} from "@/lib/services/auth-service";
import { createClient } from "@/lib/supabase/server";

vi.mock("server-only", () => ({}));

vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react");
  return {
    ...actual,
    cache: ((fn: unknown) => fn) as typeof actual.cache,
  };
});

vi.mock("next/headers", () => ({
  headers: vi.fn().mockResolvedValue(
    new Headers({
      host: "alexandria-staging.dcism.org",
      "x-forwarded-proto": "https",
    }),
  ),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

describe("auth-service hardening and usc_id minimization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("omits usc_id from registration metadata and passes /auth/confirm emailRedirectTo", async () => {
    const signUp = vi.fn().mockResolvedValue({
      data: {
        user: { id: "new-user-id", identities: [{ id: "identity-1" }] },
        session: null,
      },
      error: null,
    });
    vi.mocked(createClient).mockResolvedValue({
      auth: { signUp },
    } as never);

    const profResult = await registerMember({
      email: "prof@usc.edu.ph",
      password: "Password123!",
      profile_name: "Prof. Cruz",
      affiliation: "professor",
    });

    expect(profResult).toEqual({
      data: {
        id: "new-user-id",
        email: "prof@usc.edu.ph",
        requiresEmailVerification: true,
      },
      error: null,
    });
    expect(signUp).toHaveBeenCalledWith({
      email: "prof@usc.edu.ph",
      password: "Password123!",
      options: {
        emailRedirectTo: "https://alexandria-staging.dcism.org/auth/confirm",
        data: {
          profile_name: "Prof. Cruz",
          display_name: "Prof. Cruz",
          affiliation: "professor",
        },
      },
    });
  });

  it("validates registration input without requiring a usc_id field", () => {
    expect(
      validateRegistrationInput({
        profile_name: "Student Santos",
        email: "student@usc.edu.ph",
        affiliation: "student",
        password: "Password123!",
        confirm_password: "Password123!",
      }),
    ).toEqual({});
  });

  it("maps Supabase Auth user_banned errors to ACCOUNT_DEACTIVATED on login", async () => {
    const signInWithPassword = vi.fn().mockResolvedValue({
      data: { user: null, session: null },
      error: {
        message: "User is banned",
        code: "user_banned",
      },
    });
    vi.mocked(createClient).mockResolvedValue({
      auth: { signInWithPassword },
    } as never);

    const result = await login("banned@usc.edu.ph", "Password123!");

    expect(result.error).toMatchObject({
      code: "ACCOUNT_DEACTIVATED",
      message:
        "This account is deactivated. Contact an administrator to restore access.",
    });
  });

  it("omits usc_id from getCurrentUser profile queries and signs out deactivated users locally", async () => {
    const single = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          id: "active-user-id",
          email: "active@usc.edu.ph",
          profile_name: "Active Member",
          role: "member",
          affiliation: "student",
          created_at: "2026-01-01T00:00:00.000Z",
          deactivated_at: null,
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: "deactivated-user-id",
          email: "deactivated@usc.edu.ph",
          profile_name: "Former Student",
          role: "member",
          affiliation: "student",
          created_at: "2026-01-01T00:00:00.000Z",
          deactivated_at: "2026-06-01T00:00:00.000Z",
        },
        error: null,
      });
    const eq = vi.fn(() => ({ single }));
    const select = vi.fn(() => ({ eq }));
    const signOut = vi.fn().mockResolvedValue({ error: null });
    const getUser = vi
      .fn()
      .mockResolvedValueOnce({
        data: { user: { id: "active-user-id" } },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { user: { id: "deactivated-user-id" } },
        error: null,
      });

    vi.mocked(createClient).mockResolvedValue({
      auth: { getUser, signOut },
      from: vi.fn(() => ({ select })),
    } as never);

    const activeResult = await getCurrentUser();
    expect(select).toHaveBeenCalledWith(
      "id, email, profile_name, role, affiliation, created_at, deactivated_at",
    );
    expect(activeResult).toEqual({
      data: {
        id: "active-user-id",
        email: "active@usc.edu.ph",
        profile_name: "Active Member",
        usc_id: null,
        role: "member",
        affiliation: "student",
        created_at: "2026-01-01T00:00:00.000Z",
      },
      error: null,
    });

    const deactivatedResult = await getCurrentUser();
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(deactivatedResult.error?.code).toBe("ACCOUNT_DEACTIVATED");
  });
});
