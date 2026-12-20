// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  changeUserRoleAction,
  deactivateUserAction,
} from "@/app/admin/actions";
import { UserManagementView } from "./user-management-view";

const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh }),
}));

vi.mock("@/app/admin/actions", () => ({
  changeUserRoleAction: vi.fn(),
  deactivateUserAction: vi.fn(),
  reactivateUserAction: vi.fn(),
}));

describe("UserManagementView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("asks for confirmation before promoting a member", async () => {
    const user = userEvent.setup();

    render(
      <UserManagementView
        rows={[{
          id: "member-1",
          email: "member@usc.edu.ph",
          profile_name: "Jane Doe",
          usc_id: null,
          role: "member",
          affiliation: "student",
          created_at: "2026-07-18T00:00:00.000Z",
          deactivated_at: null,
          deactivation_reason: null,
          deactivated_by_user_id: null,
        }]}
        pagination={{ page: 1, limit: 20, total_count: 1 }}
        role="member"
        roleCounts={{ member: 1, moderator: 0, admin: 1 }}
        viewerName="Admin"
      />,
    );

    await user.click(screen.getByRole("button", { name: /promote jane doe/i }));

    expect(changeUserRoleAction).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: /promote jane doe to moderator/i }),
    ).toBeInTheDocument();
  });

  it("separates user-facing deactivation notice from internal audit reason and warns when email delivery is unconfigured", async () => {
    const user = userEvent.setup();
    vi.mocked(deactivateUserAction).mockResolvedValue({
      data: { noticeDeliveryStatus: "not_configured" },
      error: null,
    });

    render(
      <UserManagementView
        rows={[{
          id: "member-1",
          email: "member@usc.edu.ph",
          profile_name: "Jane Doe",
          usc_id: null,
          role: "member",
          affiliation: "student",
          created_at: "2026-07-18T00:00:00.000Z",
          deactivated_at: null,
          deactivation_reason: null,
          deactivated_by_user_id: null,
        }]}
        pagination={{ page: 1, limit: 20, total_count: 1 }}
        role="member"
        roleCounts={{ member: 1, moderator: 0, admin: 1 }}
        viewerName="Admin"
        emailDeliveryEnabled={false}
      />,
    );

    await user.click(screen.getByRole("button", { name: /deactivate jane doe/i }));

    expect(
      screen.getByText(/email notifications are not configured yet/i),
    ).toBeInTheDocument();

    const submitButton = screen.getByRole("button", { name: /^deactivate$/i });
    expect(submitButton).toBeDisabled();

    await user.selectOptions(
      screen.getByLabelText(/reason shared with user/i),
      "administrative_hold",
    );
    await user.type(
      screen.getByLabelText(/note for user/i),
      "Contact DCISM office to clarify ownership.",
    );
    await user.type(
      screen.getByLabelText(/internal audit reason/i),
      "Escalated by thesis adviser for duplicate upload check.",
    );

    expect(submitButton).toBeEnabled();
    await user.click(submitButton);

    expect(deactivateUserAction).toHaveBeenCalledWith(
      "member-1",
      "Escalated by thesis adviser for duplicate upload check.",
      {
        userCategory: "administrative_hold",
        userNotice: "Contact DCISM office to clarify ownership.",
      },
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      /smtp\/domain delivery is not configured yet/i,
    );
  });
});
