"use client";

import { Popover } from "@base-ui/react/popover";
import { HelpCircle } from "lucide-react";
import { PublicAccessRequirements, STUDY_PDF_GUIDANCE } from "@/components/thesis/study-guidance";
import { MAX_THESIS_PDF_BYTES } from "@/lib/upload/file-validation";

export function ResearchGuide() {
  return (
    <Popover.Root>
      <Popover.Trigger
        type="button"
        aria-label="Research guide"
        title="Research guide"
        className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--color-text-muted)] outline-none transition-colors hover:bg-[var(--color-surface-alt)] hover:text-[var(--color-text)] aria-expanded:bg-[var(--color-surface-alt)] aria-expanded:text-[var(--color-text)] focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]/60 sm:size-8"
      >
        <HelpCircle size={18} aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={8} collisionAvoidance={{ side: "flip", align: "shift", fallbackAxisSide: "none" }} className="z-[60]">
          <Popover.Popup
            aria-label="Research guide"
            className="max-h-[min(38rem,calc(100dvh-2rem))] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-[var(--color-separator-mid)] bg-[var(--color-surface)] p-4 text-sm leading-relaxed text-[var(--color-text-muted)] shadow-lg outline-none motion-safe:origin-(--transform-origin) motion-safe:transition-[opacity,transform,scale] motion-safe:duration-[150ms] data-starting-style:opacity-0 motion-safe:data-starting-style:scale-[0.97] data-ending-style:opacity-0 motion-safe:data-ending-style:scale-[0.97]"
          >
            <h2 className="font-semibold text-[var(--color-text)]">Understanding research access</h2>
            <dl className="mt-3 space-y-2.5">
              <div>
                <dt className="font-semibold text-[var(--color-text)]">Work in progress</dt>
                <dd className="text-xs">The proposal is approved and Thesis 2 or Capstone 2 is still underway, even if the manuscript is finished.</dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--color-text)]">Completed</dt>
                <dd className="text-xs">All course requirements, including the final defense, have been passed.</dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--color-text)]">Public</dt>
                <dd className="text-xs">A completed study approved for access by everyone, including guests.</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs"><strong className="text-[var(--color-text)]">University only</strong> means accepted Work in progress and Completed studies are available to active, approved USC accounts.</p>

            <div className="mt-4 space-y-2 border-t border-[var(--color-separator)] pt-3 text-xs">
              <h3 className="text-sm font-semibold text-[var(--color-text)]">Requirements for public access</h3>
              <PublicAccessRequirements />
            </div>

            <div className="mt-4 space-y-2 border-t border-[var(--color-separator)] pt-3 text-xs">
              <h3 className="text-sm font-semibold text-[var(--color-text)]">Which PDF should I submit?</h3>
              <p><strong>Work in progress</strong> — {STUDY_PDF_GUIDANCE.inProgress} A PDF is optional.</p>
              <p><strong>Completed thesis</strong> — {STUDY_PDF_GUIDANCE.thesis}</p>
              <p><strong>Completed capstone</strong> — {STUDY_PDF_GUIDANCE.capstone}</p>
              <p>Completed studies require one final PDF. Each PDF may be up to {MAX_THESIS_PDF_BYTES / (1024 * 1024)} MiB.</p>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
