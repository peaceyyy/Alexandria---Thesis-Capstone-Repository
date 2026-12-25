"use client";

import { useState } from "react";
import {
  LayoutGrid,
  List,
  Loader2,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type {
  PaginationMeta,
  ReviewStatus,
  ThesisCard,
} from "@/lib/services/types";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { WorkflowStatus } from "@/components/ui/workflow-status";
import { StudyProgressLabel } from "@/components/ui/study-progress-label";
import { ResearchAreaChip } from "@/components/ui/research-area-chip";
import { RepositorySearchBar } from "@/components/layout/repository-search-bar";
import { ResearchGuide } from "@/components/layout/research-guide";
import { FilterBar } from "@/components/layout/filter-bar";
import {
  getSubmissionStatusLabel,
  getSubmissionStatusValue,
  SubmissionStatusFilter,
} from "@/components/layout/submission-status-filter";
import {
  ResultUpdateProvider,
  useResultUpdate,
} from "@/components/layout/result-update-context";
import { useLocalStorageValue } from "@/components/layout/use-local-storage-value";
import { buildThesisPath } from "@/lib/navigation/thesis-slug";

export type BrowseThesisItem = ThesisCard & {
  reviewStatus?: ReviewStatus;
  flaggedCommentCount?: number;
};

type ThesesBrowserProps = {
  items: BrowseThesisItem[];
  pagination?: PaginationMeta | null;
  loadError?: string | null;
  isMySubmissions: boolean;
  isSchoolBrowse?: boolean;
  publicReleaseEnabled?: boolean;
};

const VIEW_STORAGE_KEY = "alex:thesis-browser-view";
type BrowseView = "comfortable" | "compact";

function splitResearchAreas(value: string | null) {
  return value
    ? value
        .split(",")
        .map((area) => area.trim())
        .filter(Boolean)
    : [];
}

function compareAuthors(
  a: ThesisCard["authors"][number],
  b: ThesisCard["authors"][number],
) {
  const roleDiff =
    (a.contribution_role === "author" ? 0 : 1) -
    (b.contribution_role === "author" ? 0 : 1);
  if (roleDiff !== 0) return roleDiff;
  const sortA = a.sort_order ?? Number.POSITIVE_INFINITY;
  const sortB = b.sort_order ?? Number.POSITIVE_INFINITY;
  if (sortA !== sortB) return sortA - sortB;
  return a.id - b.id;
}

function splitAuthorsByRole(authors: ThesisCard["authors"]) {
  const studentAuthors: ThesisCard["authors"] = [];
  const advisers: ThesisCard["authors"] = [];
  for (const entry of [...authors].sort(compareAuthors)) {
    if (entry.contribution_role === "author") {
      studentAuthors.push(entry);
    } else {
      advisers.push(entry);
    }
  }
  return { studentAuthors, advisers };
}

function ThesesBrowserInner({
  items,
  pagination = null,
  loadError = null,
  isMySubmissions,
  isSchoolBrowse = false,
  publicReleaseEnabled = false,
}: ThesesBrowserProps) {
  const { navigate, isPending } = useResultUpdate();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [storedViewMode, setStoredViewMode] =
    useLocalStorageValue(VIEW_STORAGE_KEY);
  const viewMode: BrowseView =
    storedViewMode === "comfortable" ? "comfortable" : "compact";

  const clearAllFilters = () => {
    const nextParams = new URLSearchParams();
    if (isMySubmissions) {
      nextParams.set("mine", "1");
      if (searchParams.get("status"))
        nextParams.set("status", searchParams.get("status")!);
    }
    if (searchParams.get("q")) nextParams.set("q", searchParams.get("q")!);
    const query = nextParams.toString();
    navigate(query ? `${pathname}?${query}` : pathname);
  };

  const clearSearch = () => {
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.delete("q");
    nextParams.delete("page");
    const query = nextParams.toString();
    navigate(query ? `${pathname}?${query}` : pathname);
  };

  const clearSubmissionStatus = () => {
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.delete("status");
    nextParams.delete("page");
    const query = nextParams.toString();
    navigate(query ? `${pathname}?${query}` : pathname);
  };

  const activeFilterCount =
    ["department", "area", "type", "tag"].reduce(
      (count, key) => count + searchParams.getAll(key).length,
      0,
    ) +
    Number(Boolean(searchParams.get("from"))) +
    Number(Boolean(searchParams.get("to")));

  const queryText = searchParams.get("q")?.trim() ?? "";
  const hasFilters = activeFilterCount > 0;
  const submissionStatus = getSubmissionStatusValue(
    isMySubmissions ? searchParams.get("status") : null,
  );
  const hasSubmissionStatusFilter =
    isMySubmissions && submissionStatus !== "all";
  const submissionStatusLabel = getSubmissionStatusLabel(submissionStatus);

  const currentQuery = searchParams.toString();
  const currentBrowseHref = `${pathname}${currentQuery ? `?${currentQuery}` : ""}`;
  const returnToQuery =
    currentBrowseHref !== "/home"
      ? `?returnTo=${encodeURIComponent(currentBrowseHref)}`
      : "";
  const totalCount = pagination?.total_count ?? items.length;
  const totalPages = pagination
    ? Math.max(1, Math.ceil(totalCount / pagination.limit))
    : 1;
  const goToPage = (page: number) => {
    const nextParams = new URLSearchParams(searchParams.toString());
    if (page === 1) nextParams.delete("page");
    else nextParams.set("page", String(page));
    const query = nextParams.toString();
    navigate(query ? `${pathname}?${query}` : pathname);
  };

  return (
    <>
      <section className="px-4 pt-10 pb-8 sm:px-6 sm:pt-12 xl:p-8">
        <div className="w-full">
          {/* ── Control zone ────────────────────────────────── */}
          <div className="pb-4">
            {/* Search bar */}
            <div className="mb-3">
              <RepositorySearchBar
                placeholder={
                  isMySubmissions ? "Search your submissions…" : undefined
                }
              />
            </div>
            {isMySubmissions && (
              <div>
                <SubmissionStatusFilter />
              </div>
            )}
            {!isMySubmissions && (
              <div className="hidden sm:block">
                <FilterBar />
              </div>
            )}
            {!isMySubmissions && (
              <div className="sm:hidden">
                <button
                  type="button"
                  onClick={() => setFiltersOpen(true)}
                  className="relative inline-flex min-h-9 items-center gap-2 rounded-md border border-[var(--color-separator)] bg-[var(--color-surface)] px-3 text-[13px] font-medium text-[var(--color-text-muted)] transition-colors duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand)]/40"
                >
                  <SlidersHorizontal size={14} aria-hidden />
                  Filters
                  {activeFilterCount > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--color-brand)] px-1 text-[9px] font-bold text-white shadow-sm ring-2 ring-[var(--color-surface)]">
                      {activeFilterCount}
                    </span>
                  )}
                </button>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="flex items-center gap-2 text-[19px] font-extrabold tracking-tight text-[var(--color-text)]">
                  <span
                    className="block h-5 w-0.5 rounded-full bg-[var(--color-brand)]"
                    aria-hidden
                  />
                  {isMySubmissions ? "My Submissions" : "All Research"}
                </h1>

                {queryText && (
                  <p
                    className="max-w-[min(18rem,60vw)] truncate text-[13px] text-[var(--color-text-muted)]"
                    title={`Results for “${queryText}”`}
                  >
                    Results for{" "}
                    <span className="font-medium text-[var(--color-text)]">
                      “{queryText}”
                    </span>
                  </p>
                )}

                <div
                  className="hidden h-4 w-px bg-[var(--color-separator)] sm:block"
                  aria-hidden
                />
                <p
                  className="inline-flex flex-wrap items-center text-[13px] font-medium text-[var(--color-text-muted)]"
                  aria-live="polite"
                >
                  {isPending ? (
                    <span
                      className="inline-flex items-center gap-1.5"
                      aria-hidden
                    >
                      <Loader2
                        size={13}
                        className="motion-safe:animate-spin text-[var(--color-brand)]"
                      />
                      Applying Filters…
                    </span>
                  ) : loadError ? (
                    "Results unavailable"
                  ) : (
                    `${totalCount} ${totalCount === 1 ? "study" : "studies"}`
                  )}
                  {!isMySubmissions && hasFilters && (
                    <>
                      <span className="mx-1.5 opacity-40">&middot;</span>
                      <span>
                        {activeFilterCount}{" "}
                        {activeFilterCount === 1 ? "filter" : "filters"}
                      </span>
                      <button
                        type="button"
                        onClick={clearAllFilters}
                        disabled={isPending}
                        className="ml-1.5 rounded-sm font-semibold text-[var(--color-brand-bright)] hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--color-brand)]/60 disabled:pointer-events-none disabled:opacity-50 sm:hidden"
                      >
                        Clear
                      </button>
                    </>
                  )}
                </p>
              </div>

              {/* Right: Research guide and view toggles */}
              <div
                className={
                  !isMySubmissions && publicReleaseEnabled
                    ? "ml-auto flex shrink-0 items-center gap-2"
                    : "contents"
                }
              >
                {!isMySubmissions && publicReleaseEnabled && <ResearchGuide />}
                <div
                  className="inline-flex flex-shrink-0 rounded-md border border-[var(--color-separator)] bg-[var(--color-text)]/[0.02] p-0.5 self-start sm:self-auto"
                  role="group"
                  aria-label="Result density"
                >
                  {(["compact", "comfortable"] as const).map((mode) => {
                    const active = viewMode === mode;
                    const label =
                      mode === "comfortable"
                        ? "Comfortable card view"
                        : "Compact list view";
                    const Icon = mode === "comfortable" ? LayoutGrid : List;
                    return (
                      <Button
                        key={mode}
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => setStoredViewMode(mode)}
                        aria-pressed={active}
                        aria-label={label}
                        title={label}
                        className={`rounded text-[var(--color-text-muted)] h-7 w-7 ${
                          active
                            ? "bg-[var(--color-text)]/10 text-[var(--color-text)]"
                            : "hover:text-[var(--color-text)]"
                        }`}
                      >
                        <Icon size={14} strokeWidth={2} aria-hidden />
                      </Button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
          {/* ── Result region — owns the single pending treatment ── */}
          <div
            className="relative"
            aria-busy={isPending}
            aria-label={
              isMySubmissions ? "My submissions list" : "Research results list"
            }
          >
            {/* Accessible live region — announces once per update */}
            <span
              role="status"
              aria-live="polite"
              aria-atomic="true"
              className="sr-only"
            >
              {isPending ? "Updating results…" : ""}
            </span>
            {/* Separator between control zone and content */}
            <div
              className="mb-5 border-t border-[var(--color-separator)]"
              aria-hidden
            />
            {/* Result content — fades gently after a short delay while pending to avoid flicker */}
            <div
              className={[
                "transition-opacity duration-150 motion-reduce:transition-none",
                isPending
                  ? "pointer-events-none select-none opacity-60 delay-150"
                  : "opacity-100 delay-0",
              ].join(" ")}
            >
              {loadError ? (
                <div
                  role="alert"
                  className="rounded-xl border border-[var(--color-separator)] bg-[var(--color-surface)]/50 p-6 text-center"
                >
                  <p className="text-sm text-[var(--color-text-muted)]">
                    {loadError}
                  </p>
                </div>
              ) : items.length === 0 ? (
                <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-[var(--color-separator)] bg-[var(--color-surface)]/50 p-6 text-center">
                  <Search
                    size={40}
                    className="mb-4 text-[var(--color-text-muted)]/50"
                  />
                  <h3 className="mb-1 text-base font-semibold text-[var(--color-text)]">
                    {queryText
                      ? isMySubmissions && hasSubmissionStatusFilter
                        ? "No submissions match this search and status"
                        : isMySubmissions
                          ? "No submissions match this search"
                          : "No studies match this search"
                      : hasSubmissionStatusFilter
                        ? `No submissions are ${submissionStatusLabel.toLocaleLowerCase()}`
                        : hasFilters
                          ? "No studies match these filters"
                          : isMySubmissions
                            ? "No submissions yet"
                            : publicReleaseEnabled
                              ? "No studies available yet"
                              : "No published studies yet"}
                  </h3>
                  <p className="max-w-sm text-sm text-[var(--color-text-muted)]">
                    {queryText
                      ? hasSubmissionStatusFilter
                        ? `Nothing matched “${queryText}” with the ${submissionStatusLabel.toLocaleLowerCase()} status.`
                        : `Nothing matched “${queryText}”.`
                      : hasSubmissionStatusFilter
                        ? "Try a different status or clear the status filter."
                        : hasFilters
                          ? "Try changing or clearing one of your filters."
                          : isMySubmissions
                            ? "Your submitted research will appear here."
                            : publicReleaseEnabled
                              ? "Research will appear here once it is available to you."
                              : "Published research will appear here once it is available."}
                  </p>
                  {(queryText || hasFilters || hasSubmissionStatusFilter) && (
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      {queryText && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={clearSearch}
                          disabled={isPending}
                        >
                          Clear search
                        </Button>
                      )}
                      {hasFilters && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={clearAllFilters}
                          disabled={isPending}
                        >
                          Clear filters
                        </Button>
                      )}
                      {hasSubmissionStatusFilter && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={clearSubmissionStatus}
                          disabled={isPending}
                        >
                          Clear status
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div
                  className={
                    viewMode === "comfortable"
                      ? "grid grid-cols-1 gap-5 sm:grid-cols-2 2xl:grid-cols-3"
                      : "divide-y divide-[var(--color-separator)] border-y border-[var(--color-separator)]"
                  }
                >
                  {items.map((item) => {
                    const workflowStatus =
                      isMySubmissions && item.reviewStatus
                        ? item.reviewStatus
                        : null;
                    const researchAreas = splitResearchAreas(
                      item.research_area,
                    );
                    const visibleTags = item.tags.slice(
                      0,
                      viewMode === "compact" ? 2 : 3,
                    );
                    const remainingResearchAreas = researchAreas.length - 1;
                    const remainingTags = item.tags.length - visibleTags.length;
                    const tags = (
                      <div
                        className={`flex min-w-0 flex-nowrap items-center gap-2 overflow-hidden ${
                          viewMode === "compact" ? "" : "mt-auto pt-4"
                        }`}
                      >
                        {researchAreas[0] && (
                          <ResearchAreaChip
                            area={researchAreas[0]}
                            size="compact"
                            className="flex-shrink-0 truncate"
                          />
                        )}
                        {remainingResearchAreas > 0 && (
                          <span
                            title={`${remainingResearchAreas} more research area${remainingResearchAreas === 1 ? "" : "s"}`}
                            aria-label={`${remainingResearchAreas} more research area${remainingResearchAreas === 1 ? "" : "s"}`}
                            className="flex-shrink-0 inline-flex size-5 items-center justify-center rounded-full border border-[var(--color-separator)] bg-[var(--color-text)]/[0.04] text-[10px] font-semibold text-[var(--color-text-muted)]"
                          >
                            +{remainingResearchAreas}
                          </span>
                        )}
                        {visibleTags.map((tag) => (
                          <span
                            key={tag}
                            title={tag}
                            className="flex-shrink-0 max-w-[6rem] truncate rounded-full border border-[var(--color-separator)] bg-[var(--color-text)]/[0.04] px-2 py-0.5 text-[11px] font-medium text-[var(--color-text-muted)]"
                          >
                            {tag}
                          </span>
                        ))}
                        {remainingTags > 0 && (
                          <span
                            title={`${remainingTags} more tag${remainingTags === 1 ? "" : "s"}`}
                            aria-label={`${remainingTags} more tag${remainingTags === 1 ? "" : "s"}`}
                            className="flex-shrink-0 inline-flex size-5 items-center justify-center rounded-full border border-[var(--color-separator)] bg-[var(--color-text)]/[0.04] text-[10px] font-semibold text-[var(--color-text-muted)]"
                          >
                            +{remainingTags}
                          </span>
                        )}
                      </div>
                    );

                    const { studentAuthors, advisers } = splitAuthorsByRole(
                      item.authors,
                    );
                    const studentAuthorNames = studentAuthors
                      .map((author) => author.display_name.trim())
                      .filter(Boolean);
                    const adviserNames = advisers
                      .map((adviser) => adviser.display_name.trim())
                      .filter(Boolean);
                    const studentAuthorText = studentAuthorNames.join(" • ");
                    const adviserText = adviserNames.join(" • ");
                    const adviserLabel =
                      adviserNames.length === 1 ? "Adviser:" : "Advisers:";
                    const byline = (
                      <div className="min-w-0 flex-1 text-[11px] uppercase tracking-wide text-[var(--color-text-muted)]">
                        {studentAuthorText && (
                          <p className="truncate" title={studentAuthorText}>
                            {studentAuthorText}
                          </p>
                        )}
                        <div
                          className={`flex min-w-0 items-center gap-2 ${studentAuthorText ? "mt-0.5" : ""}`}
                        >
                          <span className="shrink-0 font-semibold tabular-nums text-[var(--color-text)]">
                            {item.year}
                          </span>
                          {adviserText && (
                            <>
                              <span
                                className="h-3 w-px shrink-0 bg-[var(--color-separator-mid)]"
                                aria-hidden
                              />
                              <span
                                className="min-w-0 truncate text-[var(--color-text-muted)]"
                                title={`${adviserLabel} ${adviserText}`}
                              >
                                <span className="font-normal">
                                  {adviserLabel}
                                </span>{" "}
                                <span className="font-medium">
                                  {adviserText}
                                </span>
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    );

                    const card =
                      viewMode === "comfortable" ? (
                        <article className="group flex h-full flex-col overflow-hidden rounded-xl border border-[var(--color-separator)] bg-[var(--color-text)]/[0.03] transition-[translate,transform,border-color,background-color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-0.5 hover:border-[var(--color-text)]/20 hover:bg-[var(--color-text)]/[0.04]">
                          {/* Thumbnail */}
                          <div className="flex-shrink-0 overflow-hidden border-b border-[var(--color-separator)]">
                            {/* Branded placeholder shown until real thumbnail is available */}
                            <div className="flex aspect-[3/2] w-full items-center justify-center bg-[var(--color-surface-alt)]">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src="/brand/alexandria-mark.svg"
                                alt=""
                                aria-hidden
                                className="h-8 w-8 opacity-20 theme-invert"
                              />
                            </div>
                          </div>
                          {/* Content */}
                          <div className="flex flex-1 flex-col gap-2 px-4 py-4">
                            <div className="flex items-start justify-between gap-2">
                              {byline}
                              {workflowStatus && (
                                <WorkflowStatus
                                  status={workflowStatus}
                                  size="compact"
                                  emphasis="quiet"
                                  publicReleaseEnabled={
                                    item.publicReleased !== undefined
                                  }
                                />
                              )}
                            </div>
                            <h2 className="line-clamp-2 text-[17px] font-extrabold leading-snug text-[var(--color-text)]">
                              {item.title}
                            </h2>
                            {item.publicReleased !== undefined && (
                              <div className="text-xs font-semibold">
                                <StudyProgressLabel
                                  progress={item.project_progress}
                                  publicReleased={item.publicReleased}
                                  showAccess={
                                    !workflowStatus ||
                                    workflowStatus === "accepted"
                                  }
                                />
                              </div>
                            )}
                            <p className="line-clamp-3 text-[13px] leading-relaxed text-[var(--color-text-muted)]">
                              {item.abstract_preview}
                            </p>
                            {isMySubmissions &&
                            item.reviewStatus === "flagged" &&
                            item.flaggedCommentCount ? (
                              <p className="text-[11px] font-medium text-[var(--color-danger)]">
                                {item.flaggedCommentCount} feedback item
                                {item.flaggedCommentCount === 1 ? "" : "s"} need
                                revision
                              </p>
                            ) : null}
                            {tags}
                          </div>
                        </article>
                      ) : (
                        <article className="group px-3 py-4 transition-colors duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-[var(--color-text)]/[0.025]">
                          <div className="min-w-0">
                            {/* Row 1: Primary title anchor + right-aligned year / workflow status */}
                            <div className="flex items-start justify-between gap-4">
                              <h2 className="min-w-0 line-clamp-2 text-[15px] font-bold leading-snug text-[var(--color-text)] sm:text-[16px]">
                                {item.title}
                              </h2>
                              <div className="flex shrink-0 items-center gap-2 pt-0.5">
                                {workflowStatus && (
                                  <WorkflowStatus
                                    status={workflowStatus}
                                    size="compact"
                                    emphasis="quiet"
                                    publicReleaseEnabled={
                                      item.publicReleased !== undefined
                                    }
                                  />
                                )}
                                <span className="text-[12px] font-semibold tabular-nums text-[var(--color-text-muted)]">
                                  {item.year}
                                </span>
                              </div>
                            </div>

                            {/* Row 2: Quiet attribution line (authors emphasized, adviser dimmed) */}
                            {(studentAuthorText || adviserText) && (
                              <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[var(--color-text-muted)]">
                                {studentAuthorText && (
                                  <span
                                    className="min-w-0 truncate font-medium text-[var(--color-text)]/85"
                                    title={studentAuthorText}
                                  >
                                    {studentAuthorText}
                                  </span>
                                )}
                                {studentAuthorText && adviserText && (
                                  <span
                                    className="hidden h-3 w-px shrink-0 bg-[var(--color-separator-mid)] sm:inline-block"
                                    aria-hidden
                                  />
                                )}
                                {adviserText && (
                                  <span
                                    className="min-w-0 truncate text-[var(--color-text-muted)]"
                                    title={`${adviserLabel} ${adviserText}`}
                                  >
                                    {adviserLabel} {adviserText}
                                  </span>
                                )}
                              </div>
                            )}

                            {/* Row 3: Abstract snippet (uninterrupted after title/attribution) */}
                            <p className="mt-2 line-clamp-2 max-w-[92ch] text-[13px] leading-relaxed text-[var(--color-text-muted)]">
                              {item.abstract_preview}
                            </p>

                            {isMySubmissions &&
                            item.reviewStatus === "flagged" &&
                            item.flaggedCommentCount ? (
                              <p className="mt-2 text-[11px] font-medium text-[var(--color-danger)]">
                                {item.flaggedCommentCount} feedback item
                                {item.flaggedCommentCount === 1 ? "" : "s"}{" "}
                                need revision
                              </p>
                            ) : null}

                            {/* Row 4: Taxonomy chips left, quiet study status/access right */}
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                              {tags}
                              {item.publicReleased !== undefined && (
                                <div className="shrink-0 text-[11px] font-medium text-[var(--color-text-muted)]">
                                  <StudyProgressLabel
                                    progress={item.project_progress}
                                    publicReleased={item.publicReleased}
                                    showAccess={
                                      !workflowStatus ||
                                      workflowStatus === "accepted"
                                    }
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        </article>
                      );

                    // Keep school and Supabase record routes separate because numeric IDs can overlap.
                    if (isSchoolBrowse) {
                      return (
                        <Link
                          key={item.id}
                          href={`${buildThesisPath("/school/theses", item.id, item.title)}${returnToQuery}`}
                          className={
                            viewMode === "comfortable"
                              ? "block h-full"
                              : "block"
                          }
                        >
                          {card}
                        </Link>
                      );
                    }

                    return item.reviewStatus === "flagged" ? (
                      <Link
                        key={item.id}
                        href={`/submissions/${item.id}/corrections`}
                        className={
                          viewMode === "comfortable" ? "block h-full" : "block"
                        }
                        aria-label={`Correct flagged submission: ${item.title}`}
                      >
                        {card}
                      </Link>
                    ) : (
                      <Link
                        key={item.id}
                        href={`${buildThesisPath("/theses", item.id, item.title)}${returnToQuery}`}
                        className={
                          viewMode === "comfortable" ? "block h-full" : "block"
                        }
                      >
                        {card}
                      </Link>
                    );
                  })}
                </div>
              )}
              {!isMySubmissions &&
                !loadError &&
                pagination &&
                (pagination.page > 1 || totalPages > 1) && (
                  <nav
                    aria-label="Research result pages"
                    className="mt-6 flex flex-wrap items-center justify-between gap-3"
                  >
                    <p
                      className="text-[13px] text-[var(--color-text-muted)]"
                      aria-live="polite"
                    >
                      {items.length > 0
                        ? `Showing ${(pagination.page - 1) * pagination.limit + 1}–${(pagination.page - 1) * pagination.limit + items.length} of ${totalCount}`
                        : "No studies on this page."}
                    </p>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isPending || pagination.page <= 1}
                        onClick={() =>
                          goToPage(Math.min(pagination.page - 1, totalPages))
                        }
                      >
                        Previous
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isPending || pagination.page >= totalPages}
                        onClick={() => goToPage(pagination.page + 1)}
                      >
                        Next
                      </Button>
                    </div>
                  </nav>
                )}
            </div>{" "}
            {/* end result content fade wrapper */}
          </div>{" "}
          {/* end result region */}
        </div>
      </section>

      <Dialog
        open={filtersOpen && !isMySubmissions}
        onOpenChange={setFiltersOpen}
      >
        <DialogContent
          variant="sheet-bottom"
          className="overflow-y-auto border-[var(--color-separator)] bg-[var(--color-bg)] p-5 text-[var(--color-text)] sm:hidden"
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Filters</h2>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  clearAllFilters();
                  setFiltersOpen(false);
                }}
                disabled={isPending}
                className="text-xs font-semibold text-[var(--color-brand)] disabled:pointer-events-none disabled:opacity-50"
              >
                Clear all
              </button>
            )}
          </div>
          <FilterBar className="items-start" />
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function ThesesBrowser(props: ThesesBrowserProps) {
  return (
    <ResultUpdateProvider>
      <ThesesBrowserInner {...props} />
    </ResultUpdateProvider>
  );
}
