"use client";

import { usePathname } from "next/navigation";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { WorkspaceSidebar } from "@/components/layout/workspace-sidebar";
import type { UserRole } from "@/lib/auth/auth-contract";

export function AdminLayoutWrapper({
  children,
  role,
  profileName,
  isSchoolUploadEnabled = false,
}: {
  children: React.ReactNode;
  role: UserRole;
  email?: string;
  profileName: string;
  isSchoolUploadEnabled?: boolean;
}) {
  const pathname = usePathname();

  // Hide sidebar on the review detail page to maximize screen real estate for the focus mode
  const isReviewDetail =
    pathname.startsWith("/admin/review/") && pathname !== "/admin/review";

  if (isReviewDetail) {
    return (
      <div className="flex min-h-svh bg-[var(--color-bg)] relative">
        <div className="fixed right-4 top-4 z-40">
          <ThemeToggle />
        </div>
        <main className="flex-1 min-h-svh flex flex-col" id="admin-main-content">
          {children}
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--color-bg)] text-[var(--color-text)] xl:h-screen xl:overflow-hidden">
      <a
        href="#admin-main-content"
        className="sr-only fixed left-4 top-4 z-[60] rounded-[6px] bg-[var(--color-brand)] px-3 py-2 text-sm font-semibold text-white focus:not-sr-only focus:outline-none focus:ring-2 focus:ring-white"
      >
        Skip to content
      </a>
      <div className="grid min-h-screen grid-cols-1 xl:h-screen xl:grid-cols-[auto_minmax(0,1fr)] motion-safe:xl:transition-[grid-template-columns] motion-safe:xl:duration-200">
        <WorkspaceSidebar
          role={role}
          profileName={profileName}
          isSchoolUploadEnabled={isSchoolUploadEnabled}
        />
        <main
          className="min-w-0 flex-1 flex flex-col xl:overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          id="admin-main-content"
          tabIndex={-1}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
