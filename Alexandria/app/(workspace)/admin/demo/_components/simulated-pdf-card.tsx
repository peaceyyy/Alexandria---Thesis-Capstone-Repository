"use client";

import { StepWrapper } from "@/app/upload/_components/steps/_helpers";
import { PdfAttachmentCard } from "@/components/thesis/pdf-attachment-card";
import { useFormContext } from "react-hook-form";
import type { FormValues } from "@/lib/upload/schema";
import { STUDY_PDF_GUIDANCE } from "@/components/thesis/study-guidance";

export function SimulatedPdfCard({ template, publicReleaseEnabled = false }: { template: "thesis" | "capstone"; publicReleaseEnabled?: boolean }) {
  const { watch } = useFormContext<FormValues>();
  const isCompleted = watch("project_progress") === "completed";
  const studyType = watch("type_of_study");
  const fileName = template === "thesis" ? "sample-thesis.pdf" : "sample-capstone.pdf";

  return (
    <StepWrapper
      title="Submission materials"
      description={`This walkthrough shows how the ${publicReleaseEnabled ? "PDF" : "required PDF"} attachment is presented. No document is uploaded in presentation mode.`}
    >
      <section aria-labelledby="sample-pdf-heading">
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <div>
            <h3 id="sample-pdf-heading" className="text-sm font-semibold text-[var(--color-text)]">
              {publicReleaseEnabled ? "Study PDF" : "Thesis PDF"}
            </h3>
            <p className="mt-1 text-sm leading-5 text-[var(--color-text-muted)]">
              {publicReleaseEnabled && !isCompleted ? "A PDF is optional for Work in progress." : "A real submission requires one PDF."} This demo uses an illustrative attachment only.
            </p>
          </div>
          <span className="shrink-0 text-xs font-semibold text-[var(--color-brand)]">Simulated</span>
        </div>
        {publicReleaseEnabled && <p className="mb-3 text-sm leading-5 text-[var(--color-text-muted)]">{isCompleted ? STUDY_PDF_GUIDANCE[studyType] : STUDY_PDF_GUIDANCE.inProgress}</p>}
        <PdfAttachmentCard
          fileName={fileName}
          detail="PDF document · 2.4 MB"
          simulated
        />
      </section>
    </StepWrapper>
  );
}
