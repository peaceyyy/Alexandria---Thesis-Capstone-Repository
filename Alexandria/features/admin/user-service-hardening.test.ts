import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireRole } from "@/lib/services/_guards";
import {
  deactivateUser,
  getUsers,
  reactivateUser,
  updateUserRole,
} from "@/lib/services/user-service";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("@/lib/services/_guards", () => ({
  requireRole: vi.fn(),
}));

const rpc = vi.fn();
const updateUserById = vi.fn();

function createUserListQuery(response: {
  data: unknown[];
  count: number;
  error: unknown;
}) {
  const query = {
    select: vi.fn(),
    order: vi.fn(),
    range: vi.fn(),
    eq: vi.fn(),
    in: vi.fn(),
    is: vi.fn(),
    not: vi.fn(),
    then: (
      resolve: (value: typeof response) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve(response).then(resolve, reject),
  };

  query.select.mockReturnValue(query);
  query.order.mockReturnValue(query);
  query.range.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  query.in.mockReturnValue(query);
  query.is.mockReturnValue(query);
  query.not.mockReturnValue(query);

  return query;
}

describe("user-service hardening (Option B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateUserById.mockResolvedValue({ error: null });
    vi.mocked(createAdminClient).mockReturnValue({
      auth: {
        admin: {
          updateUserById,
        },
      },
    } as never);
    vi.mocked(requireRole).mockResolvedValue({
      id: "admin-id",
      email: "admin@usc.edu.ph",
      profile_name: "Admin",
      usc_id: null,
      role: "admin",
      affiliation: "professor",
      created_at: "2026-01-01T00:00:00.000Z",
    });
  });

  it("omits usc_id from admin user queries and normalizes usc_id to null", async () => {
    const query = createUserListQuery({
      data: [
        {
          id: "student-id",
          email: "student@usc.edu.ph",
          profile_name: "Student User",
          role: "member",
          affiliation: "student",
          created_at: "2026-01-01T00:00:00.000Z",
          deactivated_at: null,
          deactivation_reason: null,
          deactivated_by_user_id: null,
        },
      ],
      count: 1,
      error: null,
    });
    vi.mocked(createClient).mockResolvedValue({
      from: vi.fn(() => query),
    } as never);

    const result = await getUsers({ role: "member", page: 1, limit: 20 });

    expect(query.select).toHaveBeenCalledWith(
      "id, email, profile_name, role, affiliation, created_at, deactivated_at, deactivation_reason, deactivated_by_user_id",
      { count: "exact" },
    );
    expect(result.error).toBeNull();
    if (result.error) {
      throw new Error(result.error.message);
    }
    expect(result.data[0]?.usc_id).toBeNull();
  });

  it("synchronizes Supabase Auth ban_duration on deactivation and reactivation", async () => {
    rpc.mockResolvedValue({ error: null });
    vi.mocked(createClient).mockResolvedValue({ rpc } as never);

    const deactivateResult = await deactivateUser("member-id", "Graduated", {
      userCategory: "affiliation_ended",
      userNotice: "Reach out if you are still enrolled.",
    });
    const reactivateResult = await reactivateUser("member-id");

    expect(deactivateResult).toEqual({
      data: { noticeDeliveryStatus: "not_configured" },
      error: null,
    });
    expect(reactivateResult).toEqual({ data: null, error: null });
    expect(rpc).toHaveBeenNthCalledWith(1, "admin_deactivate_user", {
      target_user_id: "member-id",
      reason: "Graduated",
    });
    expect(updateUserById).toHaveBeenNthCalledWith(1, "member-id", {
      ban_duration: "876000h",
    });
    expect(rpc).toHaveBeenNthCalledWith(2, "admin_reactivate_user", {
      target_user_id: "member-id",
    });
    expect(updateUserById).toHaveBeenNthCalledWith(2, "member-id", {
      ban_duration: "none",
    });
  });

  it("keeps deactivation fail-closed if Auth ban fails after DB commit", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    rpc.mockResolvedValue({ error: null });
    updateUserById.mockResolvedValue({
      error: { message: "Auth timeout" },
    });
    vi.mocked(createClient).mockResolvedValue({ rpc } as never);

    const result = await deactivateUser("member-id", "Policy violation");

    expect(result).toEqual({
      data: { noticeDeliveryStatus: "skipped" },
      error: null,
    });
    expect(consoleErrorSpy).toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });

  it("surfaces an error when reactivation succeeds in DB but Auth unban fails", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    rpc.mockResolvedValue({ error: null });
    updateUserById.mockResolvedValue({
      error: { message: "Auth unban failed" },
    });
    vi.mocked(createClient).mockResolvedValue({ rpc } as never);

    const result = await reactivateUser("member-id");

    expect(result.error?.code).toBe("SUPABASE_ERROR");
    expect(consoleErrorSpy).toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });

  it("skips Auth ban sync when DB mutation fails or self-deactivation is blocked", async () => {
    rpc.mockResolvedValue({
      error: {
        code: "42501",
        message: "Administrators cannot be deactivated",
        details: null,
        hint: null,
      },
    });
    vi.mocked(createClient).mockResolvedValue({ rpc } as never);

    const selfResult = await deactivateUser("admin-id", "Accident");
    const rpcFailResult = await deactivateUser("other-admin-id", "Violation");
    const roleResult = await updateUserRole("member-id", "moderator");

    expect(selfResult.error?.code).toBe("FORBIDDEN");
    expect(rpcFailResult.error?.code).toBe("SUPABASE_ERROR");
    expect(roleResult.error?.code).toBe("SUPABASE_ERROR");
    expect(updateUserById).not.toHaveBeenCalled();
  });
});
