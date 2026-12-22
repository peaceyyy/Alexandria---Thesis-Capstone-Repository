"use client";

import { useState } from "react";
import { Info } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  getStudyDisplayLabel,
  type ProjectProgress,
} from "@/lib/domain/progress-policy";

export function StudyProgressLabel({
  progress,
  publicReleased,
  showAccess = true,
}: {
  progress: ProjectProgress | null | undefined;
  publicReleased?: boolean;
  showAccess?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const label = getStudyDisplayLabel(progress, publicReleased);
  if (publicReleased === undefined) return <span>{label}</span>;
  const description = publicReleased
    ? "Department verified release requirements. Available to everyone."
    : progress === "completed"
      ? "Final defense passed. Visible to USC accounts only until the department verifies release requirements (e.g., conference presentation for theses, deployment for capstones)."
      : progress === "in_progress"
        ? "Proposal approved (Thesis 1 / Capstone 1). Visible to USC accounts only until completed and released by the department."
        : "Academic progress has not been verified yet. Staff must set progress before approval.";
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span>{label}</span>
      {showAccess && !publicReleased && progress != null && (
        <span className="text-[var(--color-text-muted)]">
          · University only
        </span>
      )}
      <Tooltip open={open} onOpenChange={setOpen}>
        <TooltipTrigger
          delay={200}
          render={
            <span
              role="img"
              tabIndex={0}
              aria-label={description}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setOpen((current) => !current);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  event.stopPropagation();
                  setOpen((current) => !current);
                } else if (event.key === "Escape" && open) {
                  event.stopPropagation();
                  setOpen(false);
                }
              }}
              className="inline-flex shrink-0 cursor-help items-center rounded-sm text-[var(--color-text-muted)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]/60"
            >
              <Info size={13} aria-hidden />
            </span>
          }
        />
        <TooltipContent side="top">{description}</TooltipContent>
      </Tooltip>
    </span>
  );
}
