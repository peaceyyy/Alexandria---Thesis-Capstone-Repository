// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthGateway } from "@/lib/auth/auth-gateway";
import { SignUpForm } from "./sign-up-form";

const push = vi.fn();
const replace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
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

describe("SignUpForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders USC email without a usc_id field and redirects to verify-email on signup", async () => {
    const user = userEvent.setup();
    const registerMember = vi.fn().mockResolvedValue({
      data: {
        id: "user-1",
        email: "prof@usc.edu.ph",
        requiresEmailVerification: true,
      },
      error: null,
    });
    const gateway = makeGateway({ registerMember });

    render(<SignUpForm gateway={gateway} />);

    expect(screen.queryByLabelText(/usc id/i)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/full name/i), "Prof. Ana Cruz");
    await user.type(screen.getByLabelText(/usc email/i), "Prof@USC.EDU.PH");
    await user.selectOptions(screen.getByLabelText(/affiliation/i), "professor");
    await user.type(screen.getByLabelText(/^password$/i), "Password1!");
    await user.type(screen.getByLabelText(/^confirm password$/i), "Password1!");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(registerMember).toHaveBeenCalledWith({
      profile_name: "Prof. Ana Cruz",
      email: "prof@usc.edu.ph",
      affiliation: "professor",
      password: "Password1!",
    });
    expect(push).toHaveBeenCalledWith("/verify-email?email=prof%40usc.edu.ph");
  });

  it("offers a direct login link when the USC email is already registered", async () => {
    const user = userEvent.setup();
    const registerMember = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: "EMAIL_ALREADY_REGISTERED",
        message: "An account with this @usc.edu.ph email already exists. Log in instead.",
      },
    });

    render(<SignUpForm gateway={makeGateway({ registerMember })} />);

    await user.type(screen.getByLabelText(/full name/i), "Alumni User");
    await user.type(screen.getByLabelText(/usc email/i), "alumni@usc.edu.ph");
    await user.selectOptions(screen.getByLabelText(/affiliation/i), "alumni");
    await user.type(screen.getByLabelText(/^password$/i), "Password1!");
    await user.type(screen.getByLabelText(/^confirm password$/i), "Password1!");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(screen.getByRole("alert")).toHaveTextContent(/already exists/i);
    expect(screen.getByRole("link", { name: /go to log in/i })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("clears inline field errors as the user fills out missing fields", async () => {
    const user = userEvent.setup();

    render(<SignUpForm gateway={makeGateway()} />);

    await user.click(screen.getByRole("button", { name: /create account/i }));
    expect(screen.getByText(/enter your full name/i)).toBeInTheDocument();
    expect(
      screen.getByText("Select your USC affiliation."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/currently enrolled as of this a\.y\. and active faculty/i),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(/full name/i), "Alex Rivera");
    await user.selectOptions(screen.getByLabelText(/affiliation/i), "student");

    expect(
      screen.queryByText(/enter your full name/i),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Select your USC affiliation."),
    ).not.toBeInTheDocument();
  });
});
