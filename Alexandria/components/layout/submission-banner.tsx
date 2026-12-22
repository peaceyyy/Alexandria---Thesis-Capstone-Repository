"use client";

import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Reads ?submitted=1 from the URL and shows a premium floating toast.
 * Auto-dismisses after 5 seconds with a smooth animation.
 */
export function SubmissionBanner() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const kind =
    params.get("verified") === "1"
      ? "verified"
      : params.get("published") === "1"
        ? "published"
        : params.get("accepted") === "1"
          ? "accepted"
          : params.get("resubmitted") === "1"
          ? "resubmitted"
          : params.get("submitted") === "1"
            ? "submitted"
            : null;

  const dismiss = useCallback(() => {
    const nextParams = new URLSearchParams(params.toString());
    nextParams.delete("verified");
    nextParams.delete("submitted");
    nextParams.delete("resubmitted");
    nextParams.delete("published");
    nextParams.delete("accepted");
    router.replace(
      nextParams.size ? `${pathname}?${nextParams.toString()}` : pathname,
      { scroll: false },
    );
  }, [params, pathname, router]);

  if (!kind) return null;

  return <SubmissionToast key={kind} kind={kind} onDismiss={dismiss} />;
}

function SubmissionToast({
  kind,
  onDismiss,
}: {
  kind: "verified" | "submitted" | "resubmitted" | "published" | "accepted";
  onDismiss: () => void;
}) {
  const [isExiting, setIsExiting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsExiting(true), 5000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isExiting) return;
    const timer = setTimeout(onDismiss, 250);
    return () => clearTimeout(timer);
  }, [isExiting, onDismiss]);

  const isResubmitted = kind === "resubmitted";
  const isPublished = kind === "published";
  const isAccepted = kind === "accepted";
  const isVerified = kind === "verified";

  return (
    <div
      className={cn(
        "fixed z-50 flex pointer-events-none px-4",
        isResubmitted
          ? "bottom-5 right-0 justify-end"
          : "left-0 right-0 top-24 justify-center",
      )}
    >
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "pointer-events-auto flex items-center gap-3 overflow-hidden border border-[var(--color-success)]/25 bg-[var(--color-surface-alt)] py-2.5 pl-3 pr-4 text-sm shadow-2xl shadow-[var(--color-success)]/10 transition-[opacity,translate,transform] duration-[250ms] ease-[var(--ease-out)] motion-reduce:transition-opacity motion-reduce:duration-150",
          isResubmitted ? "w-full max-w-sm rounded-md" : "rounded-full",
          isExiting
            ? cn(
                "opacity-0",
                isResubmitted ? "motion-safe:translate-x-4" : "motion-safe:-translate-y-4",
              )
            : cn(
                "opacity-100 translate-x-0 translate-y-0 starting:opacity-0",
                isResubmitted
                  ? "motion-safe:starting:translate-x-4"
                  : "motion-safe:starting:-translate-y-4",
              ),
        )}
      >
        {/* Icon wrapper */}
        <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-[var(--color-success)]/10">
          <CheckCircle2
            size={16}
            className="text-[var(--color-success)]"
            aria-hidden
          />
        </div>

        {/* Messaging */}
        <p className="text-[var(--color-text)]">
          <span className="font-semibold text-[var(--color-text)]">
            {isVerified
              ? "Email verified!"
              : isPublished
                ? "Thesis published!"
                : isAccepted
                  ? "Study accepted!"
                  : isResubmitted
                  ? "Submitted for review."
                  : "Thesis submitted!"}
          </span>{" "}
          <span className="text-[var(--color-text-muted)]">
            {isVerified
              ? "Your @usc.edu.ph account is active. Welcome to Alexandria!"
              : isPublished
                ? "This staff record is now visible in the repository."
                : isAccepted
                  ? "Your study is now available in the repository."
                  : isResubmitted
                  ? "Editing is locked until it is flagged again."
                  : "Pending moderator review."}
          </span>
        </p>

        {/* Divider */}
        <div className="ml-2 h-4 w-px bg-[var(--color-separator-mid)]" />

        {/* Close Button */}
        <button
          type="button"
          onClick={() => setIsExiting(true)}
          aria-label="Dismiss notification"
          className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--color-text-muted)] transition-colors duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-[var(--color-text)]/10 hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]"
        >
          <X size={14} aria-hidden />
        </button>
      </div>
    </div>
  );
}
