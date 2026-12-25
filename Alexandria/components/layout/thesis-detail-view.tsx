import { Download, ExternalLink } from "lucide-react";
import type { ThesisDetail } from "@/lib/services/types";
import DetailsSidebar from "@/components/layout/details-sidebar";
import { RecommendationsPreview } from "@/components/layout/recommendations-preview";
import { CiteApaButton } from "@/components/thesis/cite-apa-button";
import { BackLink } from "@/components/ui/back-link";
import { ResearchAreaChip } from "@/components/ui/research-area-chip";
import { StudyProgressLabel } from "@/components/ui/study-progress-label";

type ThesisDetailViewProps = {
  thesis: ThesisDetail;
  returnHref: string;
  isMySubmissionView?: boolean;
  isOwnSubmission?: boolean;
  availableSections?: {
    lessonsLearned?: boolean;
    relatedTheses?: boolean;
  };
  relatedHrefBase?: string;
};

function splitList(value: string | null) {
  return value
    ? value
        .split(/\n|,/)
        .map((entry) => entry.trim())
        .filter(Boolean)
    : [];
}

/** Shared thesis detail layout used by both Supabase and DCISM school routes. */
export function ThesisDetailView({
  thesis,
  returnHref,
  isMySubmissionView = false,
  isOwnSubmission = false,
  availableSections,
  relatedHrefBase = "/theses",
}: ThesisDetailViewProps) {
  const showLessons = availableSections?.lessonsLearned ?? true;
  const showRelated = availableSections?.relatedTheses ?? true;
  const showRightSidebar = showLessons || showRelated;
  const researchAreas = splitList(thesis.research_area);
  const ownerStatus =
    isMySubmissionView &&
    isOwnSubmission &&
    (thesis.reviewStatus === "for_review" || thesis.reviewStatus === "accepted")
      ? thesis.reviewStatus
      : null;

  return (
    <div
      className={`grid grid-cols-1 ${
        showRightSidebar
          ? "xl:h-full xl:min-h-0 xl:overflow-hidden xl:grid-cols-[minmax(0,1fr)_320px]"
          : ""
      }`}
    >
      <section
        className={`px-4 pt-10 pb-8 sm:px-6 sm:pt-12 xl:p-8 ${
          showRightSidebar
            ? "xl:overflow-y-auto xl:border-r xl:border-white/15 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            : ""
        }`}
      >
          <div className="mb-6 flex items-center gap-3">
            <BackLink
              href={returnHref}
              label="Back"
              className="h-9 rounded-full border border-[var(--color-separator-mid)] px-3 text-xs font-semibold hover:border-[var(--color-brand-bright)]/35"
            />
          </div>

          <h1 className="max-w-4xl text-2xl font-extrabold leading-tight tracking-tight text-[var(--color-text)]">
            {thesis.title}
          </h1>

          <div className="mt-2 text-sm leading-6 text-[var(--color-text-muted)]">
            {thesis.authors
              .filter((author) => author.contribution_role === "author")
              .map((author) => author.display_name)
              .join(" • ")}{" "}
            | {thesis.year}
            {thesis.conference && ` | ${thesis.conference}`}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--color-text-muted)]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--color-text)]">
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  thesis.publicReleased || thesis.project_progress === "completed"
                    ? "bg-[var(--color-success)]"
                    : thesis.project_progress === "in_progress"
                      ? "bg-[var(--color-chip-cyan-text)]"
                      : "bg-[var(--color-text-muted)]"
                }`}
                aria-hidden="true"
              />
              <StudyProgressLabel progress={thesis.project_progress} publicReleased={thesis.publicReleased} showAccess={thesis.reviewStatus === "accepted"} />
            </span>
            {thesis.proposal_approved_on && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {thesis.study_type === "capstone" ? "Capstone 1 approved" : "Thesis 1 approved"} {thesis.proposal_approved_on}
                </span>
              </>
            )}
            {thesis.completed_on && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">Final defense {thesis.completed_on}</span>
              </>
            )}
            {thesis.conference_presented_on && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">Conference presented {thesis.conference_presented_on}</span>
              </>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {thesis.publication_link && (
              <a
                href={
                  thesis.publication_link.startsWith("http")
                    ? thesis.publication_link
                    : `https://${thesis.publication_link}`
                }
                target="_blank"
                rel="noopener noreferrer"
                title="View original publication"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-[var(--color-border-interactive)] bg-[var(--color-surface-alt)] px-3 text-xs font-semibold text-[var(--color-text)] transition-[color,background-color,border-color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:border-[var(--color-brand-bright)]/45 hover:bg-[var(--color-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_oklch,var(--color-brand-bright)_25%,transparent)]"
              >
                <ExternalLink size={14} aria-hidden="true" />
                View publication
              </a>
            )}
            <CiteApaButton thesis={thesis} />
          </div>

          {(thesis.teaser_thumbnail || (thesis.study_type === "capstone" && thesis.deployment_link)) && (
            <section className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-start">
              {thesis.teaser_thumbnail && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={thesis.teaser_thumbnail.preview_path}
                  alt={thesis.teaser_thumbnail.alt}
                  className="aspect-video w-full max-w-xl rounded-xl border border-[var(--color-separator-mid)] object-cover sm:w-80"
                />
              )}
              {thesis.study_type === "capstone" && thesis.deployment_link && (
                <a
                  href={thesis.deployment_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-[var(--color-brand)] px-3 text-xs font-semibold text-white transition-colors hover:bg-[var(--color-brand-bright)]"
                >
                  <ExternalLink size={14} aria-hidden />
                  Open deployed system
                </a>
              )}
            </section>
          )}

          {ownerStatus && (
            <p
              className={
                ownerStatus === "for_review"
                  ? "mt-3 inline-flex rounded-full border border-[var(--color-chip-cyan-bd)] bg-[var(--color-chip-cyan-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--color-chip-cyan-text)]"
                  : "mt-3 inline-flex rounded-full border border-[var(--color-chip-green-bd)] bg-[var(--color-chip-green-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--color-chip-green-text)]"
              }
            >
              {ownerStatus === "for_review" ? "Under review" : thesis.publicReleased !== undefined ? "Accepted" : "Published"}
            </p>
          )}
          <div className="mt-6">
            <h2 className="text-lg font-semibold leading-snug text-[var(--color-text)]">
              Abstract
            </h2>
            <p className="mt-2 max-w-[75ch] text-sm leading-6 text-[var(--color-text-muted)]">
              {thesis.abstract}
            </p>
          </div>

          {thesis.recommendations && (
            <div className="mt-6">
              <RecommendationsPreview
                recommendations={thesis.recommendations}
              />
            </div>
          )}

          {(researchAreas.length > 0 || thesis.tags.length > 0) && (
            <div className="mt-6">
              <h2 className="text-lg font-semibold leading-snug text-[var(--color-text)]">
                Research Area & Keywords
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {researchAreas.map((area) => (
                  <ResearchAreaChip key={area} area={area} />
                ))}
                {thesis.tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center rounded-full border border-[var(--color-separator-mid)] bg-[var(--color-surface-alt)] px-3 py-1 text-xs text-[var(--color-text-muted)]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          )}

          <section className="mt-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold leading-snug text-[var(--color-text)]">
                Preview
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                {thesis.file_access.has_primary_file && thesis.file_access.download_path && (
                  <a
                    href={thesis.file_access.download_path}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--color-border-interactive)] bg-[var(--color-surface-alt)] px-3 text-xs font-semibold text-[var(--color-text)] transition-colors hover:border-[var(--color-brand-bright)]/45 hover:bg-[var(--color-surface)]"
                  >
                    <Download size={14} aria-hidden />
                    Download PDF
                  </a>
                )}
                {thesis.file_access.preview_path && (
                  <a
                    href={thesis.file_access.preview_path}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open PDF in new tab"
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--color-border-interactive)] bg-[var(--color-surface-alt)] px-3 text-xs font-semibold text-[var(--color-text)] transition-colors hover:border-[var(--color-brand-bright)]/45 hover:bg-[var(--color-surface)]"
                  >
                    <ExternalLink size={14} aria-hidden />
                    Open PDF
                  </a>
                )}
              </div>
            </div>

            {thesis.file_access.has_primary_file &&
            thesis.file_access.preview_path ? (
              <iframe
                title={`PDF preview: ${thesis.title}`}
                src={thesis.file_access.preview_path}
                className="mt-3 h-[72vh] min-h-[32rem] w-full rounded-lg border border-[var(--color-separator-mid)] bg-[var(--color-surface)]"
              />
            ) : (
              <p className="mt-3 text-sm text-[var(--color-text-muted)]">
                A PDF preview is not available for this thesis.
              </p>
            )}
          </section>
        </section>

      {showRightSidebar && (
        <DetailsSidebar
          thesis={thesis}
          showLessons={showLessons}
          showRelated={showRelated}
          relatedHrefBase={relatedHrefBase}
        />
      )}
    </div>
  );
}
