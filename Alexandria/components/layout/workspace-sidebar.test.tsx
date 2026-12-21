import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WorkspaceSidebar } from "./workspace-sidebar";

vi.mock("next/navigation", () => ({
  usePathname: () => "/home",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/auth/actions", () => ({ logoutAction: vi.fn() }));

describe("WorkspaceSidebar", () => {
  it("keeps anonymous navigation focused on browsing", () => {
    render(<WorkspaceSidebar role={null} />);

    expect(screen.getByRole("link", { name: /browse research/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /alexandria credits/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /my submissions/i })).not.toBeInTheDocument();
    expect(screen.getByText(/coming later/i)).toBeInTheDocument();
  });

  it("shows My submissions for signed-in members", () => {
    render(<WorkspaceSidebar role="member" profileName="Alex" />);

    expect(screen.getByRole("link", { name: /my submissions/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^dashboard$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /user management/i })).not.toBeInTheDocument();
  });

  it("shows Dashboard and All Submissions for moderators without User Management or Presentation demo", () => {
    render(<WorkspaceSidebar role="moderator" profileName="Mod" isSchoolUploadEnabled />);

    expect(screen.getByRole("link", { name: /all submissions/i })).toHaveAttribute("href", "/school/review");
    expect(screen.getByRole("link", { name: /^dashboard$/i })).toHaveAttribute("href", "/admin/dashboard");
    expect(screen.queryByRole("link", { name: /user management/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /presentation demo/i })).not.toBeInTheDocument();
  });

  it("shows Dashboard and User Management for admins without Presentation demo", () => {
    render(<WorkspaceSidebar role="admin" profileName="Admin" isSchoolUploadEnabled />);

    expect(screen.getByRole("link", { name: /^dashboard$/i })).toHaveAttribute("href", "/admin/dashboard");
    expect(screen.getByRole("link", { name: /user management/i })).toHaveAttribute("href", "/admin/users");
    expect(screen.queryByRole("link", { name: /presentation demo/i })).not.toBeInTheDocument();
  });
});
