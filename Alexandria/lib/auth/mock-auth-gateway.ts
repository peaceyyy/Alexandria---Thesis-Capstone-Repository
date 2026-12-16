import type { AuthGateway } from "./auth-gateway";

const wait = () => new Promise((resolve) => window.setTimeout(resolve, 250));

export const mockAuthGateway: AuthGateway = {
  async clearSession() {
    await wait();
    return { data: null, error: null };
  },

  async login(email) {
    await wait();

    if (email.toLowerCase() === "error@usc.edu.ph") {
      return {
        data: null,
        error: {
          code: "SUPABASE_ERROR",
          message: "The email or password is incorrect.",
        },
      };
    }

    const role = email.startsWith("admin")
      ? "admin"
      : email.startsWith("moderator")
        ? "moderator"
        : "member";

    return {
      data: {
        id: "mock-user",
        email,
        profile_name: "Alexandria Member",
        usc_id: null,
        role,
        affiliation: "student",
        created_at: "2026-06-01T00:00:00.000Z",
      },
      error: null,
    };
  },

  async registerMember(payload) {
    await wait();
    return {
      data: {
        id: "mock-user",
        email: payload.email.trim().toLowerCase(),
        requiresEmailVerification: true,
      },
      error: null,
    };
  },

  async resendVerification(email) {
    await wait();
    return {
      data: { email: email.trim().toLowerCase() },
      error: null,
    };
  },
};
