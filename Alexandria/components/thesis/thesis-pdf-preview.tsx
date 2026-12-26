"use client";

import { useSyncExternalStore } from "react";
import { Download, ExternalLink, FileText } from "lucide-react";

type InlinePdfState = "pending" | "supported" | "unsupported";

const MOBILE_USER_AGENT_PATTERN = /Android|iPhone|iPad|iPod|Mobile/i;

function canRenderInlinePdf(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }

  const nav = navigator as Navigator & { pdfViewerEnabled?: boolean };
  if (nav.pdfViewerEnabled === false) {
    return false;
  }

  // Touch-first devices (including iOS Safari and Android "Desktop site" mode)
  // either prompt a download or render broken single-page PDF iframes.
  if (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches
  ) {
    return false;
  }

  if (MOBILE_USER_AGENT_PATTERN.test(navigator.userAgent)) {
    return false;
  }

  return true;
}

function subscribeToPointerCapability(onStoreChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }

  const mediaQuery = window.matchMedia("(pointer: coarse)");
  mediaQuery.addEventListener("change", onStoreChange);
  return () => mediaQuery.removeEventListener("change", onStoreChange);
}

function getInlinePdfSnapshot(): InlinePdfState {
  return canRenderInlinePdf() ? "supported" : "unsupported";
}

function getServerInlinePdfSnapshot(): InlinePdfState {
  // Never mount the PDF iframe during SSR/initial hydration so mobile browsers
  // do not fetch the PDF URL and trigger a download before detection runs.
  return "pending";
}

type ThesisPdfPreviewProps = {
  title: string;
  previewUrl: string | null;
  downloadUrl?: string | null;
  downloadFileName?: string;
  variant?: "default" | "admin-mock";
};

function PdfActionButtons({
  previewUrl,
  downloadUrl,
  downloadFileName,
  variant,
  compact = false,
}: {
  previewUrl: string | null;
  downloadUrl?: string | null;
  downloadFileName?: string;
  variant: "default" | "admin-mock";
  compact?: boolean;
}) {
  if (!previewUrl && !downloadUrl) {
    return null;
  }

  const isAdminMock = variant === "admin-mock";
  const heightClass = compact ? "h-9" : "h-10";
  const baseButtonClass = isAdminMock
    ? `inline-flex ${heightClass} items-center justify-center gap-1.5 rounded-[7px] px-3 text-[12px] font-semibold transition`
    : `inline-flex ${heightClass} items-center justify-center gap-1.5 rounded-md border border-[var(--color-border-interactive)] bg-[var(--color-surface-alt)] px-3 text-xs font-semibold text-[var(--color-text)] transition-colors hover:border-[var(--color-brand-bright)]/45 hover:bg-[var(--color-surface)]`;
  const downloadClass = isAdminMock
    ? `${baseButtonClass} border border-white/10 bg-white/[0.04] text-[#d8dadc] hover:bg-white/[0.08]`
    : baseButtonClass;
  const openClass = isAdminMock
    ? `${baseButtonClass} bg-[#368bfe] text-white hover:opacity-90`
    : baseButtonClass;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {downloadUrl && (
        <a
          href={downloadUrl}
          download={downloadFileName}
          className={downloadClass}
        >
          <Download size={14} aria-hidden="true" />
          Download PDF
        </a>
      )}
      {previewUrl && (
        <a
          href={previewUrl}
          target="_blank"
          rel="noopener noreferrer"
          title="Open PDF in new tab"
          className={openClass}
        >
          <ExternalLink size={14} aria-hidden="true" />
          Open PDF
        </a>
      )}
    </div>
  );
}

/**
 * Renders an inline PDF iframe only on browsers that support inline PDF previews.
 * Mobile and PDF-viewer-less browsers get a clean action card instead of a broken
 * frame or an automatic download prompt on page load.
 */
export function ThesisPdfPreview({
  title,
  previewUrl,
  downloadUrl = null,
  downloadFileName,
  variant = "default",
}: ThesisPdfPreviewProps) {
  const inlinePdfState = useSyncExternalStore(
    subscribeToPointerCapability,
    getInlinePdfSnapshot,
    getServerInlinePdfSnapshot,
  );

  const isAdminMock = variant === "admin-mock";
  const hasPreview = Boolean(previewUrl);
  const showHeaderActions =
    inlinePdfState === "supported" || (!hasPreview && Boolean(downloadUrl));

  const body = !hasPreview ? (
    <p
      className={
        isAdminMock
          ? "mt-3 text-sm text-[#9ea4ad]"
          : "mt-3 text-sm text-[var(--color-text-muted)]"
      }
    >
      A PDF preview is not available for this thesis.
    </p>
  ) : inlinePdfState === "pending" ? (
    <div
      aria-label="Checking PDF preview support"
      className={
        isAdminMock
          ? "mt-3 h-32 w-full rounded-[8px] border border-white/10 bg-[#14181c] sm:h-[420px]"
          : "mt-3 h-36 w-full rounded-lg border border-[var(--color-separator-mid)] bg-[var(--color-surface-alt)] sm:h-[72vh] sm:min-h-[32rem]"
      }
    />
  ) : inlinePdfState === "supported" ? (
    <iframe
      title={`PDF preview: ${title}`}
      src={previewUrl ?? undefined}
      className={
        isAdminMock
          ? "mt-4 h-[420px] w-full rounded-[8px] border border-white/10 bg-white"
          : "mt-3 h-[72vh] min-h-[32rem] w-full rounded-lg border border-[var(--color-separator-mid)] bg-[var(--color-surface)]"
      }
    />
  ) : (
    <div
      className={
        isAdminMock
          ? "mt-3 flex flex-col gap-3 rounded-[8px] border border-white/10 bg-[#14181c] p-4"
          : "mt-3 flex flex-col gap-3 rounded-lg border border-[var(--color-separator-mid)] bg-[var(--color-surface-alt)] p-4"
      }
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className={
            isAdminMock
              ? "flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-[#8ec5ff]"
              : "flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[var(--color-separator-mid)] bg-[var(--color-surface)] text-[var(--color-brand-bright)]"
          }
        >
          <FileText size={18} />
        </span>
        <div className="min-w-0">
          <p
            className={
              isAdminMock
                ? "text-sm font-semibold text-white"
                : "text-sm font-semibold text-[var(--color-text)]"
            }
          >
            Inline PDF preview isn&apos;t available on this browser.
          </p>
          <p
            className={
              isAdminMock
                ? "mt-1 text-xs leading-5 text-[#9ea4ad]"
                : "mt-1 text-xs leading-5 text-[var(--color-text-muted)]"
            }
          >
            Open the PDF or download it to read this thesis.
          </p>
        </div>
      </div>

      <PdfActionButtons
        previewUrl={previewUrl}
        downloadUrl={downloadUrl}
        downloadFileName={downloadFileName}
        variant={variant}
      />
    </div>
  );

  if (isAdminMock) {
    return (
      <div className="mt-3">
        {showHeaderActions && (
          <PdfActionButtons
            previewUrl={previewUrl}
            downloadUrl={downloadUrl}
            downloadFileName={downloadFileName}
            variant={variant}
            compact
          />
        )}
        {body}
      </div>
    );
  }

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold leading-snug text-[var(--color-text)]">
          Preview
        </h2>
        {showHeaderActions && (
          <PdfActionButtons
            previewUrl={previewUrl}
            downloadUrl={downloadUrl}
            downloadFileName={downloadFileName}
            variant={variant}
            compact
          />
        )}
      </div>
      {body}
    </section>
  );
}
