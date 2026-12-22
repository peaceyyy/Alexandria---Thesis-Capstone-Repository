export const STUDY_PDF_GUIDANCE = {
  inProgress: "You may upload your proposal, current draft or full manuscript. Prefer the conference-format paper if you have already submitted one.",
  thesis: "Prefer the formatted paper you submitted to the conference, even if acceptance or presentation is still pending.",
  capstone: "Upload the final capstone paper or report. Prefer the conference-format version if one is available.",
} as const;

export function PublicAccessRequirements() {
  return (
    <>
      <p><strong>Thesis</strong> — Actual conference presentation, with its name and date. Journal publication is optional.</p>
      <p><strong>Capstone</strong> — Actual deployment verified by the department.</p>
      <p>Both require a passed final defense, a final PDF, and department approval with permission to share the work publicly.</p>
    </>
  );
}
