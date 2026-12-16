// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthGateway } from "@/lib/auth/auth-gateway";
import { LoginForm } from "./login-form";

const replace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
}));

function makeGateway(overrides: Partial<AuthGateway> = {}): AuthGateway {
  return {
    login: vi.fn(),
    clearSession: vi.fn(),
    registerMember: vi.fn(),
    resendVerification: vi.fn(),
    ...overrides,
  };
}

describe("LoginForm", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.clearAllMocks();
  });

  it("offers inline resend recovery when Supabase reports email_not_confirmed", async () => {
    const user = userEvent.setup();
    const login = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: "EMAIL_NOT_CONFIRMED",
        message: "Verify your @usc.edu.ph email before logging in.",
      },
    });
    const resendVerification = vi.fn().mockResolvedValue({
      data: { email: "prof@usc.edu.ph" },
      error: null,
    });

    render(<LoginForm gateway={makeGateway({ login, resendVerification })} />);

    await user.type(screen.getByLabelText(/usc email/i), "prof@usc.edu.ph");
    await user.type(screen.getByLabelText(/^password$/i), "Password1!");
    await user.click(screen.getByRole("button", { name: /^login$/i }));

    expect(screen.getByRole("alert")).toHaveTextContent(/verify your @usc\.edu\.ph email/i);

    await user.click(
      screen.getByRole("button", { name: /resend verification email/i }),
    );

    expect(resendVerification).toHaveBeenCalledWith("prof@usc.edu.ph");
    expect(screen.getByRole("status")).toHaveTextContent(/fresh verification link/i);
  });

  it("clears inline field errors on input and shows admin recovery guidance", async () => {
    const user = userEvent.setup();

    render(<LoginForm gateway={makeGateway()} />);

    await user.click(screen.getByRole("button", { name: /^login$/i }));
    expect(
      screen.getByText(/use your @usc\.edu\.ph email address/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/enter your password/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/usc email/i), "student@usc.edu.ph");
    expect(
      screen.queryByText(/use your @usc\.edu\.ph email address/i),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /forgot password\?/i }),
    );
    expect(
      screen.getByRole("button", { name: /forgot password\?/i }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("status")).toHaveTextContent(
      /contact a dcism administrator/i,
    );
  });
});
