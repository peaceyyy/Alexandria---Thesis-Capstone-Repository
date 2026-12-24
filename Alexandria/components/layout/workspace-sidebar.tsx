"use client";

import { type MouseEvent, useState } from "react";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  BookOpen,
  ClipboardList,
  FileText,
  LayoutDashboard,
  Loader2,
  LockKeyhole,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Upload,
  HelpCircle,
  Users,
} from "lucide-react";
import FaqModal from "./faq-modal";
import CreditsModal from "@/components/credits/credits-modal";
import type { UserRole } from "@/lib/auth/auth-contract";
import { logoutAction } from "@/lib/auth/actions";
import { getRoleDisplay } from "@/lib/auth/role-display";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { AlexandriaBrandLockup } from "@/components/ui/alexandria-brand-lockup";
import { AuthInterceptModal } from "@/app/(auth)/_components/auth-intercept-modal";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ActionTooltip, TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import styles from "./filter-sidebar.module.css";
import { useLocalStorageValue } from "@/components/layout/use-local-storage-value";
import { useWorkspaceNavigationRequest } from "@/components/layout/workspace-shell";

type WorkspaceSidebarProps = {
  role: UserRole | null;
  profileName?: string | null;
  flaggedSubmissionCount?: number;
  isSchoolUploadEnabled?: boolean;
  publicReleaseEnabled?: boolean;
};

const STORAGE_KEY = "alex:public-sidebar-collapsed";
const LEGACY_STORAGE_KEY = "alex:filter-sidebar-collapsed";

function NavLinkPendingIndicator({ hasBadge = false }: { hasBadge?: boolean }) {
  const { pending } = useLinkStatus();
  if (!pending) return null;

  return (
    <span
      className={cn(
        styles.navPendingIndicator,
        hasBadge && styles.navPendingIndicatorWithBadge,
      )}
      aria-hidden
    >
      <Loader2 size={12} className="motion-safe:animate-spin" aria-hidden />
    </span>
  );
}

function SidebarContent({
  role,
  profileName,
  flaggedSubmissionCount = 0,
  isSchoolUploadEnabled = false,
  className,
  isCollapsed = false,
  isDrawer = false,
  onToggleCollapse,
  onNavigate,
  onOpenCredits,
  onOpenFaq,
}: WorkspaceSidebarProps & {
  className?: string;
  isCollapsed?: boolean;
  isDrawer?: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
  onOpenCredits: () => void;
  onOpenFaq: () => void;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requestNavigation = useWorkspaceNavigationRequest();
  const display = getRoleDisplay(role);
  const accountName = profileName?.trim() || display.label;
  const isPrivileged = role === "admin" || role === "moderator";
  const contributeHref = isSchoolUploadEnabled ? "/school/upload" : "/upload";
  const uploadActive = pathname === "/upload" || pathname.startsWith("/school/upload");
  const submissionsHref = isSchoolUploadEnabled ? "/school/submissions" : "/home?mine=1";
  const browseActive = pathname === "/home";
  const supabaseSubmissionsActive = !isSchoolUploadEnabled && pathname === "/home" && searchParams.get("mine") === "1";
  const submissionsActive = isSchoolUploadEnabled
    ? pathname.startsWith("/school/submissions")
    : supabaseSubmissionsActive;
  const schoolReviewActive = pathname.startsWith("/school/review");
  const adminDashboardActive =
    pathname === "/admin/dashboard" ||
    pathname.startsWith("/admin/dashboard/") ||
    pathname.startsWith("/admin/activity") ||
    pathname.startsWith("/admin/all-studies");
  const adminUsersActive =
    pathname === "/admin/users" || pathname.startsWith("/admin/users/");
  const currentActiveHref = uploadActive
    ? contributeHref
    : adminUsersActive
      ? "/admin/users"
      : adminDashboardActive
        ? "/admin/dashboard"
        : schoolReviewActive
          ? "/school/review"
          : submissionsActive
            ? submissionsHref
            : browseActive
              ? "/home"
              : null;
  const routeKey = `${pathname}?${searchParams.toString()}`;
  const [pendingNav, setPendingNav] = useState<{ href: string; fromRoute: string } | null>(null);
  const pendingHref = pendingNav && pendingNav.fromRoute === routeKey ? pendingNav.href : null;
  const activeHref = pendingHref ?? currentActiveHref;
  const isContributeActive = activeHref === contributeHref;
  const isBrowseActive = activeHref === "/home";
  const isSubmissionsActive = activeHref === submissionsHref;
  const isSchoolReviewActive = activeHref === "/school/review";
  const isAdminDashboardActive = activeHref === "/admin/dashboard";
  const isAdminUsersActive = activeHref === "/admin/users";

  const handleGuardedLinkClick = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    const isModifiedClick =
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0 ||
      event.defaultPrevented;
    if (!isModifiedClick && href !== pathname && !requestNavigation(href)) {
      event.preventDefault();
      onNavigate?.();
      return false;
    }
    onNavigate?.();
    return !isModifiedClick;
  };

  const handleNavClick = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (!handleGuardedLinkClick(event, href)) return;
    if (href === currentActiveHref) {
      setPendingNav(null);
    } else {
      setPendingNav({ href, fromRoute: routeKey });
    }
  };

  return (
    <TooltipProvider>
    <aside
      id="public-workspace-sidebar"
      className={cn(
        styles.sidebar,
        isCollapsed && styles.collapsed,
        "flex h-full flex-col",
        className,
      )}
      aria-label="Alexandria navigation"
    >
      <div className={cn(styles.sidebarInner, isDrawer && styles.drawerInner)}>
        <div className={styles.brandRow}>
          <Link
            href="/home"
            className={styles.brand}
            aria-label="Alexandria repository home"
            onClick={(event) => handleNavClick(event, "/home")}
          >
            <AlexandriaBrandLockup wordmarkClassName={styles.brandName} />
          </Link>
        </div>

        <div className={styles.ctaRow}>
          {!role ? (
            <AuthInterceptModal iconOnly={false} triggerClassName={styles.ctaButton} />
          ) : (
            <Link
              href={contributeHref}
              className={cn(styles.ctaButton, isContributeActive && styles.ctaButtonActive)}
              aria-current={isContributeActive ? "page" : undefined}
              aria-label="Contribute a thesis"
              title="Contribute"
              onClick={(event) => handleNavClick(event, contributeHref)}
            >
              <span className={styles.ctaIconSlot} aria-hidden>
                <Upload size={14} aria-hidden />
              </span>
              <span className={styles.ctaLabel} aria-hidden={isCollapsed || undefined}>
                Contribute
              </span>
              <NavLinkPendingIndicator />
            </Link>
          )}
        </div>

        <nav className={styles.workspaceNav} aria-label="Repository navigation">
          <Link
            href="/home"
            className={cn(styles.workspaceAction, isBrowseActive && styles.workspaceActionActive)}
            aria-current={isBrowseActive ? "page" : undefined}
            aria-label={isCollapsed ? "Browse research" : undefined}
            title={isCollapsed ? "Browse research" : undefined}
            onClick={(event) => handleNavClick(event, "/home")}
          >
            <span className={styles.workspaceIconSlot} aria-hidden>
              <BookOpen size={15} aria-hidden />
            </span>
            <span className={styles.workspaceLabel} aria-hidden={isCollapsed || undefined}>
              Browse research
            </span>
            <NavLinkPendingIndicator />
          </Link>
          {role && (
            <Link
              href={submissionsHref}
              className={cn(styles.workspaceAction, isSubmissionsActive && styles.workspaceActionActive)}
              aria-current={isSubmissionsActive ? "page" : undefined}
              aria-label={isCollapsed ? "My Submissions" : undefined}
              title={isCollapsed ? "My Submissions" : undefined}
              onClick={(event) => handleNavClick(event, submissionsHref)}
            >
              <span className={styles.workspaceIconSlot} aria-hidden>
                <FileText size={15} aria-hidden />
              </span>
              <span
                className={cn(
                  styles.workspaceLabel,
                  flaggedSubmissionCount > 0 && styles.workspaceLabelWithBadge,
                )}
                aria-hidden={isCollapsed || undefined}
              >
                My Submissions
              </span>
              {flaggedSubmissionCount > 0 && (
                <span className={styles.revisionBadge} aria-hidden={isCollapsed || undefined}>
                  {flaggedSubmissionCount}
                </span>
              )}
              <NavLinkPendingIndicator hasBadge={flaggedSubmissionCount > 0} />
            </Link>
          )}
          {role && isSchoolUploadEnabled && isPrivileged && (
            <Link
              href="/school/review"
              className={cn(styles.workspaceAction, isSchoolReviewActive && styles.workspaceActionActive)}
              aria-current={isSchoolReviewActive ? "page" : undefined}
              aria-label={isCollapsed ? "All Submissions" : undefined}
              title={isCollapsed ? "All Submissions" : undefined}
              onClick={(event) => handleNavClick(event, "/school/review")}
            >
              <span className={styles.workspaceIconSlot} aria-hidden>
                <ClipboardList size={15} aria-hidden />
              </span>
              <span className={styles.workspaceLabel} aria-hidden={isCollapsed || undefined}>
                All Submissions
              </span>
              <NavLinkPendingIndicator />
            </Link>
          )}
        </nav>

        {isPrivileged && (
          <nav className={styles.workspaceNav} aria-label="Administration">
            <p className={styles.workspaceNavLabel} aria-hidden={isCollapsed || undefined}>
              Admin
            </p>
            <Link
              href="/admin/dashboard"
              className={cn(styles.workspaceAction, isAdminDashboardActive && styles.workspaceActionActive)}
              aria-current={isAdminDashboardActive ? "page" : undefined}
              aria-label={isCollapsed ? "Dashboard" : undefined}
              title={isCollapsed ? "Dashboard" : undefined}
              onClick={(event) => handleNavClick(event, "/admin/dashboard")}
            >
              <span className={styles.workspaceIconSlot} aria-hidden>
                <LayoutDashboard size={15} aria-hidden />
              </span>
              <span className={styles.workspaceLabel} aria-hidden={isCollapsed || undefined}>
                Dashboard
              </span>
              <NavLinkPendingIndicator />
            </Link>
            {role === "admin" && (
              <Link
                href="/admin/users"
                className={cn(styles.workspaceAction, isAdminUsersActive && styles.workspaceActionActive)}
                aria-current={isAdminUsersActive ? "page" : undefined}
                aria-label={isCollapsed ? "User Management" : undefined}
                title={isCollapsed ? "User Management" : undefined}
                onClick={(event) => handleNavClick(event, "/admin/users")}
              >
                <span className={styles.workspaceIconSlot} aria-hidden>
                  <Users size={15} aria-hidden />
                </span>
                <span className={styles.workspaceLabel} aria-hidden={isCollapsed || undefined}>
                  User Management
                </span>
                <NavLinkPendingIndicator />
              </Link>
            )}
          </nav>
        )}

        <div
          className={cn(styles.comingLater, "pt-1 text-[11px] text-[var(--color-text-muted)]")}
          aria-hidden={isCollapsed || undefined}
          inert={isCollapsed || undefined}
        >
          <div className="flex items-center gap-2 font-semibold uppercase tracking-[0.12em]">
            <LockKeyhole size={12} aria-hidden />
            <span>Coming later</span>
          </div>
          <p className={cn(styles.comingLaterCopy, "mt-2 leading-5")}>
            Bookmarks and saved drafts will live in your library.
          </p>
        </div>

        <div className={styles.bottomBlock}>
          <div className={styles.utilityRow}>
            <ActionTooltip label="Alexandria credits" side="top">
              <button
                type="button"
                className={styles.utilityTile}
                aria-label="Alexandria credits"
                onClick={onOpenCredits}
              >
                <Users size={15} aria-hidden />
              </button>
            </ActionTooltip>

            <ActionTooltip label="Frequently asked questions" side="top">
              <button
                type="button"
                className={styles.utilityTile}
                aria-label="Frequently asked questions"
                onClick={onOpenFaq}
              >
                <HelpCircle size={15} aria-hidden />
              </button>
            </ActionTooltip>

            <ThemeToggle presentation="strip" className={styles.utilityTile} />
          </div>

          <footer className={styles.accountArea}>
            {role ? (
              <div className={cn(styles.accountPill, styles.accountPillSignedIn, display.className)}>
                <Link href="/profile" draggable={false} className={styles.accountLink} aria-label={`Open profile for ${accountName}`} title={accountName} onClick={(event) => handleGuardedLinkClick(event, "/profile")}>
                  <span className={styles.roleMarker} aria-hidden>{display.abbreviation}</span>
                  <span className={styles.accountName} aria-hidden={isCollapsed || undefined}>{accountName}</span>
                </Link>
                <form action={logoutAction} className={styles.logoutForm}>
                  <ActionTooltip label="Log out" side="top">
                    <button type="submit" className={styles.logoutBtn} aria-label="Log out">
                      <LogOut size={14} aria-hidden />
                    </button>
                  </ActionTooltip>
                </form>
              </div>
            ) : (
              <ActionTooltip label="Log in or create a @usc.edu.ph account" side="top">
                <Link href="/login" draggable={false} className={cn(styles.accountPill, styles.accountLink, display.className)} aria-label="Guest — sign in to Alexandria" onClick={(event) => handleGuardedLinkClick(event, "/login")}>
                  <span className={styles.roleMarker} aria-hidden>{display.abbreviation}</span>
                  <span className={styles.accountName} aria-hidden={isCollapsed || undefined}>Guest · Sign in</span>
                </Link>
              </ActionTooltip>
            )}
          </footer>
        </div>
      </div>

      {onToggleCollapse && (
        <button
          type="button"
          className={styles.collapseButton}
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!isCollapsed}
          aria-controls="public-workspace-sidebar"
          title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          onClick={onToggleCollapse}
        >
          {isCollapsed ? <PanelLeftOpen size={14} aria-hidden /> : <PanelLeftClose size={14} aria-hidden />}
        </button>
      )}
    </aside>
    </TooltipProvider>
  );
}

/** Shared public navigation for repository, detail, and profile routes. */
export function WorkspaceSidebar(props: WorkspaceSidebarProps) {
  const [storedCollapsed, setStoredCollapsed] = useLocalStorageValue(STORAGE_KEY);
  const [storedLegacyCollapsed] = useLocalStorageValue(LEGACY_STORAGE_KEY);
  const isCollapsed = (storedCollapsed ?? storedLegacyCollapsed) === "1";
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [faqOpen, setFaqOpen] = useState(false);

  const toggleCollapse = () => {
    setStoredCollapsed(isCollapsed ? "0" : "1");
  };

  const handleOpenCredits = () => {
    setDrawerOpen(false);
    setCreditsOpen(true);
  };

  const handleOpenFaq = () => {
    setDrawerOpen(false);
    setFaqOpen(true);
  };

  return (
    <>
      <SidebarContent {...props} className="hidden xl:flex xl:flex-col" isCollapsed={isCollapsed} onToggleCollapse={toggleCollapse} onOpenCredits={handleOpenCredits} onOpenFaq={handleOpenFaq} />
      <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DialogContent
          variant="drawer-left"
          className="overflow-y-auto border-[var(--color-separator)] bg-[var(--color-bg)] p-0 text-[var(--color-text)]"
        >
          <SidebarContent {...props} isDrawer className="border-0" onNavigate={() => setDrawerOpen(false)} onOpenCredits={handleOpenCredits} onOpenFaq={handleOpenFaq} />
        </DialogContent>
      </Dialog>
      <CreditsModal isOpen={creditsOpen} onOpenChange={setCreditsOpen} />
      <FaqModal isOpen={faqOpen} onOpenChange={setFaqOpen} publicReleaseEnabled={props.publicReleaseEnabled} />
      <button
        type="button"
        onClick={() => setDrawerOpen(true)}
        className="fixed left-0 top-1/2 z-30 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-r-md border border-l-0 border-[var(--color-separator-mid)] bg-[var(--color-surface)] text-[var(--color-text-muted)] transition-colors hover:border-[var(--color-brand-bright)]/30 hover:bg-[var(--color-surface-alt)] hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]/30 xl:hidden"
        aria-label="Open navigation"
        title="Open navigation"
      >
        <PanelLeftOpen size={16} aria-hidden />
      </button>
    </>
  );
}
