import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WorkspaceSidebar } from "./workspace-sidebar";
import { WorkspaceShell, useWorkspaceNavigationGuard } from "./workspace-shell";

let mockPathname = "/home";
let mockSearchParams = "";
let mockLinkPending = false;

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useSearchParams: () => new URLSearchParams(mockSearchParams),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    onClick,
    children,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    href: string;
    children?: ReactNode;
  }) => (
    <a
      href={href}
      {...props}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(event);
        // Prevent jsdom "Not implemented: navigation" after sidebar click handlers inspect defaultPrevented.
        event.preventDefault();
      }}
    >
      {children}
    </a>
  ),
  useLinkStatus: () => ({ pending: mockLinkPending }),
}));

vi.mock("@/lib/auth/actions", () => ({ logoutAction: vi.fn() }));

describe("WorkspaceSidebar", () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockPathname = "/home";
    mockSearchParams = "";
    mockLinkPending = false;
  });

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

  it("marks hidden labels aria-hidden and Coming later inert when collapsed while keeping links accessible", () => {
    render(<WorkspaceSidebar role="admin" profileName="Admin" isSchoolUploadEnabled />);

    fireEvent.click(screen.getByRole("button", { name: /collapse sidebar/i }));

    expect(screen.getByRole("button", { name: /expand sidebar/i })).toHaveAttribute("aria-expanded", "false");

    const browseLink = screen.getByRole("link", { name: /browse research/i });
    const dashboardLink = screen.getByRole("link", { name: /^dashboard$/i });
    const usersLink = screen.getByRole("link", { name: /user management/i });
    const contributeLink = screen.getByRole("link", { name: /contribute a thesis/i });

    expect(browseLink).not.toHaveAttribute("inert");
    expect(dashboardLink).not.toHaveAttribute("inert");
    expect(usersLink).not.toHaveAttribute("inert");
    expect(contributeLink).not.toHaveAttribute("inert");

    expect(screen.getByText("Browse research")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("Admin", { selector: "p" })).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("Contribute")).toHaveAttribute("aria-hidden", "true");

    const comingLaterBlock = screen.getByText(/coming later/i).closest("div")?.parentElement;
    expect(comingLaterBlock).toHaveAttribute("aria-hidden", "true");
    expect(comingLaterBlock).toHaveAttribute("inert");
  });

  it("updates the active nav indicator optimistically on click before pathname changes", () => {
    render(<WorkspaceSidebar role="admin" profileName="Admin" isSchoolUploadEnabled />);

    const browseLink = screen.getByRole("link", { name: /browse research/i });
    const dashboardLink = screen.getByRole("link", { name: /^dashboard$/i });
    const usersLink = screen.getByRole("link", { name: /user management/i });

    expect(browseLink).toHaveAttribute("aria-current", "page");
    expect(dashboardLink).not.toHaveAttribute("aria-current");

    fireEvent.click(usersLink, { ctrlKey: true });
    expect(browseLink).toHaveAttribute("aria-current", "page");
    expect(usersLink).not.toHaveAttribute("aria-current");

    fireEvent.click(dashboardLink);
    expect(dashboardLink).toHaveAttribute("aria-current", "page");
    expect(browseLink).not.toHaveAttribute("aria-current");
  });

  it("renders a quiet aria-hidden pending indicator when useLinkStatus reports pending", () => {
    mockLinkPending = true;
    const { container } = render(<WorkspaceSidebar role="member" profileName="Alex" />);

    expect(container.querySelectorAll(".animate-spin, [class*='navPendingIndicator']").length).toBeGreaterThan(0);
    container.querySelectorAll("[class*='navPendingIndicator']").forEach((node) => {
      expect(node).toHaveAttribute("aria-hidden", "true");
    });
  });

  it("marks Contribute as the active route on /school/upload", () => {
    mockPathname = "/school/upload";
    render(<WorkspaceSidebar role="member" profileName="Alex" isSchoolUploadEnabled />);

    expect(screen.getByRole("link", { name: /contribute a thesis/i })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: /browse research/i })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("blocks sidebar navigation when a workspace form registers a dirty guard", () => {
    mockPathname = "/school/upload";
    const onBlocked = vi.fn();

    function DirtyForm() {
      useWorkspaceNavigationGuard(true, onBlocked);
      return <div>Wizard</div>;
    }

    render(
      <WorkspaceShell role="member" profileName="Alex" isSchoolUploadEnabled>
        <DirtyForm />
      </WorkspaceShell>,
    );

    fireEvent.click(screen.getByRole("link", { name: /browse research/i }));
    expect(onBlocked).toHaveBeenCalledWith("/home");
    expect(screen.getByRole("link", { name: /contribute a thesis/i })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("keeps the FAQ modal open when launched from the mobile navigation drawer", () => {
    render(<WorkspaceSidebar role="member" profileName="Alex" publicReleaseEnabled />);

    fireEvent.click(screen.getByRole("button", { name: /open navigation/i }));
    const drawer = screen.getByRole("dialog");
    const faqButtons = drawer.querySelectorAll('button[aria-label="Frequently asked questions"]');
    expect(faqButtons).toHaveLength(1);
    fireEvent.click(faqButtons[0]);

    expect(screen.getByRole("dialog", { name: /frequently asked questions/i })).toBeInTheDocument();
  });
});
