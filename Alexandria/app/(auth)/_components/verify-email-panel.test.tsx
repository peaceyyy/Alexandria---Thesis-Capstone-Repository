// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthGateway } from "@/lib/auth/auth-gateway";
import { VerifyEmailPanel } from "./verify-email-panel";

function makeGateway(overrides: Partial<AuthGateway> = {}): AuthGateway {
  return {
    login: vi.fn(),
    clearSession: vi.fn(),
    registerMember: vi.fn(),
    resendVerification: vi.fn(),
    ...overrides,
  };
}

describe("VerifyEmailPanel", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.clearAllMocks();
  });

  it("resends verification email in pending mode and starts a 60s cooldown", async () => {
    const user = userEvent.setup();
    const resendVerification = vi.fn().mockResolvedValue({
      data: { email: "student@usc.edu.ph" },
      error: null,
    });

    render(
      <VerifyEmailPanel
        mode="pending"
        initialEmail="Student@USC.EDU.PH"
        gateway={makeGateway({ resendVerification })}
      />,
    );

    const emailDisplay = screen.getByTitle("student@usc.edu.ph");
    expect(emailDisplay).toBeInTheDocument();
    expect(emailDisplay).toHaveTextContent("student@usc.edu.ph");
    expect(emailDisplay).not.toHaveClass("break-all");
    expect(screen.getByText("student")).toHaveClass("[overflow-wrap:anywhere]");
    expect(screen.getByText("@usc.edu.ph")).toHaveClass("whitespace-nowrap");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    const feedbackSlot = document.querySelector(".min-h-10");
    expect(feedbackSlot).toBeInTheDocument();
    expect(feedbackSlot).toBeEmptyDOMElement();

    await user.click(
      screen.getByRole("button", { name: /resend verification email/i }),
    );

    expect(resendVerification).toHaveBeenCalledWith("student@usc.edu.ph");
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(/fresh verification link/i);
    expect(feedbackSlot).toContainElement(status);
    expect(feedbackSlot).not.toHaveAttribute("aria-live");
    expect(
      screen.getByRole("button", { name: /resend available in \d+s/i }),
    ).toBeDisabled();
  });

  it("renders error feedback as an alert inside the reserved feedback slot", async () => {
    const user = userEvent.setup();
    const resendVerification = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: "RATE_LIMITED",
        message: "Please wait a minute before requesting another verification email.",
      },
    });

    render(
      <VerifyEmailPanel
        mode="pending"
        initialEmail="24103175+test6@usc.edu.ph"
        gateway={makeGateway({ resendVerification })}
      />,
    );

    const feedbackSlot = document.querySelector(".min-h-10");
    expect(feedbackSlot).toBeInTheDocument();
    expect(feedbackSlot).toBeEmptyDOMElement();
    expect(feedbackSlot).not.toHaveAttribute("aria-live");

    await user.click(
      screen.getByRole("button", { name: /resend verification email/i }),
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/please wait a minute/i);
    expect(feedbackSlot).toContainElement(alert);
  });

  it("accepts a USC email in error mode before requesting a new link", async () => {
    const user = userEvent.setup();
    const resendVerification = vi.fn().mockResolvedValue({
      data: { email: "prof@usc.edu.ph" },
      error: null,
    });

    render(
      <VerifyEmailPanel
        mode="error"
        reason="expired_or_invalid"
        gateway={makeGateway({ resendVerification })}
      />,
    );

    expect(
      screen.getByRole("heading", { name: /verification link expired/i }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(/usc email/i), "prof@usc.edu.ph");
    await user.click(
      screen.getByRole("button", { name: /send new verification link/i }),
    );

    expect(resendVerification).toHaveBeenCalledWith("prof@usc.edu.ph");
  });
});
