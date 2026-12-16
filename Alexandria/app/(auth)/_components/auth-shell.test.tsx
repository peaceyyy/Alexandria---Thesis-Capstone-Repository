// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AuthShell } from "./auth-shell";

describe("AuthShell", () => {
  it("explains USC member vs guest access and links to guest browsing and GitHub", () => {
    render(
      <AuthShell>
        <div>Form slot</div>
      </AuthShell>,
    );

    expect(
      screen.getByRole("heading", { name: /thesis and capstone hub/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/with a @usc\.edu\.ph account/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/how member accounts and thesis review work/i),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/limited to completed, already-published theses/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /browse as guest/i }),
    ).toHaveAttribute("href", "/home");
    expect(
      screen.getByRole("link", { name: /github.*opens in a new tab/i }),
    ).toHaveAttribute("rel", "noopener noreferrer");
  });
});
