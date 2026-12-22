"use client";

import { usePathname } from "next/navigation";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { WorkspaceSidebar } from "@/components/layout/workspace-sidebar";
import type { UserRole } from "@/lib/auth/auth-contract";

export function WorkspaceShell({
  children,
  role,
  profileName,
  isSchoolUploadEnabled = false,
  publicReleaseEnabled = false,
  flaggedSubmissionCount = 0,
}: {
  children: React.ReactNode;
  role: UserRole | null;
  profileName: string | null;
  isSchoolUploadEnabled?: boolean;
  publicReleaseEnabled?: boolean;
  flaggedSubmissionCount?: number;
}) {
  const pathname = usePathname();

  // Hide sidebar on the admin review detail page to preserve focus mode.
  const isReviewDetail =
    pathname.startsWith("/admin/review/") && pathname !== "/admin/review";

  if (isReviewDetail) {
    return (
      <div className="relative flex min-h-svh bg-[var(--color-bg)] text-[var(--color-text)]">
        <div className="fixed right-4 top-4 z-40">
          <ThemeToggle />
        </div>
        <main className="flex min-h-svh flex-1 flex-col" id="workspace-main-content">
          {children}
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--color-bg)] text-[var(--color-text)] xl:h-screen xl:overflow-hidden">
      <a
        href="#workspace-main-content"
        className="sr-only fixed left-4 top-4 z-[60] rounded-[6px] bg-[var(--color-brand)] px-3 py-2 text-sm font-semibold text-white focus:not-sr-only focus:outline-none focus:ring-2 focus:ring-white"
      >
        Skip to content
      </a>
      <div className="grid min-h-screen grid-cols-1 xl:h-screen xl:grid-cols-[auto_minmax(0,1fr)]">
        <WorkspaceSidebar
          role={role}
          profileName={profileName}
          isSchoolUploadEnabled={isSchoolUploadEnabled}
          publicReleaseEnabled={publicReleaseEnabled}
          flaggedSubmissionCount={flaggedSubmissionCount}
        />
        <main
          className="min-w-0 flex-1 flex flex-col xl:min-h-0 xl:overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          id="workspace-main-content"
          tabIndex={-1}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
