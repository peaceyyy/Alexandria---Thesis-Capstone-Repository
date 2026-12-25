"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";

import {
  formSchema,
  createThesisFormSchema,
  getFieldStepMap,
  type FormValues,
  STEPS,
} from "@/lib/upload/schema";
import { serializeResearchAreaIds } from "@/lib/domain/research-areas";
import { submitThesis } from "@/lib/services/submission-service";
import { submitSchoolThesis } from "@/lib/services/school-submission-service";
import {
  validateTeaserThumbnail,
  validateThesisPdf,
} from "@/lib/upload/file-validation";

import { useWorkspaceNavigationGuard } from "@/components/layout/workspace-shell";
import { Stepper } from "@/app/upload/_components/stepper";
import { useStepCompletion } from "@/app/upload/_components/use-step-completion";
import { ExitWarningDialog } from "@/app/upload/_components/exit-warning-dialog";
import { SubmitConfirmDialog } from "@/app/upload/_components/submit-confirm-dialog";

import { StepStudyBasics } from "@/app/upload/_components/steps/step-study-basics";
import { StepPublication } from "@/app/upload/_components/steps/step-publication";
import { StepPeople } from "@/app/upload/_components/steps/step-people";
import { StepContent } from "@/app/upload/_components/steps/step-content";
import { StepInsights } from "@/app/upload/_components/steps/step-insights";
import { StepUpload } from "@/app/upload/_components/steps/step-upload";
import { StepReview } from "@/app/upload/_components/steps/step-review";
import { cn } from "@/lib/utils";
import styles from "./thesis-upload-wizard.module.css";

const TOTAL_STEPS = STEPS.length;

type ThesisUploadWizardProps = {
  mode?: "supabase" | "school";
  publicReleaseEnabled?: boolean;
  autoAcceptSubmission?: boolean;
};

/** Shared 7-step submission wizard supporting both Supabase and DCISM school uploads. */
export function ThesisUploadWizard({
  mode = "supabase",
  publicReleaseEnabled = false,
  autoAcceptSubmission = false,
}: ThesisUploadWizardProps) {
  const router = useRouter();
  const isSchoolMode = mode === "school";
  const showTeaser = !isSchoolMode;

  const [currentStep, setCurrentStep] = useState(1);
  const [direction, setDirection] = useState<"forward" | "backward">("forward");
  const [animKey, setAnimKey] = useState(0);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [selectedTeaser, setSelectedTeaser] = useState<File | null>(null);
  const [teaserError, setTeaserError] = useState<string | null>(null);

  const [showExitWarning, setShowExitWarning] = useState(false);
  const [pendingExitHref, setPendingExitHref] = useState("/home");
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [wizardStatus, setWizardStatus] = useState("");

  // Stable request ID per school submission attempt so retries recover the committed record.
  const attemptRequestIdRef = useRef<string | null>(null);

  const methods = useForm<FormValues>({
    resolver: zodResolver(
      publicReleaseEnabled ? createThesisFormSchema(true) : formSchema,
    ),
    mode: "onChange",
    defaultValues: {
      title: "",
      abstract: "",
      department: "CS",
      type_of_study: "thesis",
      project_progress: "in_progress",
      proposal_approved_on: "",
      completed_on: "",
      conference_presented_on: "",
      research_areas: [],
      authors: [
        {
          user_id: null,
          display_name: "",
          contribution_role: "author",
          sort_order: 1,
        },
      ],
      tags: [],
      publication_date: "",
      publication_link: "",
      deployment_link: "",
      conference: "",
      recommendations: "",
      lessons_learned: [],
    },
  });

  const projectProgress = methods.watch("project_progress");
  const studyType = methods.watch("type_of_study");
  const isPdfRequired = !isSchoolMode || projectProgress === "completed";

  useEffect(() => {
    const subscription = methods.watch(() => {
      attemptRequestIdRef.current = null;
    });
    return () => subscription.unsubscribe();
  }, [methods]);

  const { isDirty, errors } = methods.formState;
  const fieldStepMap = useMemo(
    () => getFieldStepMap(publicReleaseEnabled),
    [publicReleaseEnabled],
  );
  const isSupplementalStepComplete = useCallback(
    (step: number) => step !== 6 || !isPdfRequired || Boolean(selectedFile),
    [isPdfRequired, selectedFile],
  );
  const { completedSteps, markStepIncomplete, validateStep } =
    useStepCompletion({
      methods,
      fieldStepMap,
      isSupplementalStepComplete,
    });

  const hasUnsavedChanges =
    isDirty || Boolean(selectedFile) || Boolean(selectedTeaser);

  useEffect(() => {
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const handleBlockedNavigation = useCallback((href: string) => {
    setPendingExitHref(href);
    setShowExitWarning(true);
  }, []);

  useWorkspaceNavigationGuard(
    hasUnsavedChanges && !isSubmitting,
    handleBlockedNavigation,
  );

  const goToStep = useCallback(
    (step: number) => {
      const clamped = Math.max(1, Math.min(step, TOTAL_STEPS));
      setDirection(clamped > currentStep ? "forward" : "backward");
      setCurrentStep(clamped);
      setAnimKey((k) => k + 1);
      const scrollContainer = document.getElementById("workspace-main-content");
      if (
        scrollContainer &&
        scrollContainer.scrollHeight > scrollContainer.clientHeight
      ) {
        scrollContainer.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    },
    [currentStep],
  );

  const handleStepClick = useCallback(
    async (step: number) => {
      if (step === currentStep) return;
      await validateStep(currentStep);
      goToStep(step);
    },
    [currentStep, goToStep, validateStep],
  );

  function handleBack() {
    goToStep(currentStep - 1);
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (currentStep < TOTAL_STEPS) {
      const isValid = await validateStep(currentStep, { shouldFocus: true });

      if (isValid) {
        setWizardStatus(`Step ${currentStep + 1} of ${TOTAL_STEPS}.`);
        goToStep(currentStep + 1);
      } else {
        if (currentStep === 6 && isPdfRequired && !selectedFile) {
          setFileError("Please attach a thesis PDF before continuing.");
          setWizardStatus(
            "Attach your thesis PDF before continuing to review.",
          );
          return;
        }
        const stepLabel =
          STEPS[currentStep - 1]?.label ?? `Step ${currentStep}`;
        setWizardStatus(
          `${stepLabel} needs attention. Correct the highlighted fields before continuing.`,
        );
      }
    } else {
      await handleOpenSubmit();
    }
  }

  function handleBackToHome() {
    if (hasUnsavedChanges) {
      setPendingExitHref("/home");
      setShowExitWarning(true);
    } else {
      router.push("/home");
    }
  }

  async function handleFileChange(file: File | null) {
    attemptRequestIdRef.current = null;
    setFileError(null);
    if (!file) {
      setSelectedFile(null);
      if (isPdfRequired) {
        markStepIncomplete(6);
      }
      return;
    }
    const validationError = await validateThesisPdf(file);
    if (validationError) {
      setFileError(validationError);
      setSelectedFile(null);
      markStepIncomplete(6);
      return;
    }
    setSelectedFile(file);
  }

  async function handleTeaserChange(file: File | null) {
    setTeaserError(null);
    if (!file) {
      setSelectedTeaser(null);
      return;
    }
    const validationError = await validateTeaserThumbnail(file);
    if (validationError) {
      setSelectedTeaser(null);
      setTeaserError(validationError);
      return;
    }
    setSelectedTeaser(file);
  }

  async function handleOpenSubmit() {
    const isValid = await methods.trigger();
    if (!isValid || (isPdfRequired && !selectedFile)) {
      if (isPdfRequired && !selectedFile) {
        setFileError("Please attach a thesis PDF before submitting.");
      }
      return;
    }
    setShowSubmitConfirm(true);
  }

  async function handleConfirmSubmit() {
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const data = methods.getValues();
      const isCompleted = data.project_progress === "completed";
      const isThesis = data.type_of_study === "thesis";
      const isCapstone = data.type_of_study === "capstone";

      const payload = {
        title: data.title,
        abstract: data.abstract,
        department: data.department,
        research_area: serializeResearchAreaIds(data.research_areas),
        authors: data.authors,
        tags: data.tags,
        project_progress: data.project_progress,
        proposal_approved_on: data.proposal_approved_on,
        ...(publicReleaseEnabled
          ? {
              completed_on: isCompleted ? data.completed_on : "",
              conference_presented_on:
                isCompleted && isThesis ? data.conference_presented_on : "",
            }
          : {}),
        publication_date: isCompleted ? data.publication_date : "",
        publication_link: isCompleted ? data.publication_link : "",
        deployment_link:
          isCompleted && isCapstone
            ? data.deployment_link || undefined
            : undefined,
        conference:
          isCompleted && (!publicReleaseEnabled || isThesis)
            ? data.conference
            : "",
        recommendations: data.recommendations,
        lessons_learned: data.lessons_learned.join("\n"),
        study_type: data.type_of_study,
      };

      const submissionPacket = new FormData();
      submissionPacket.set("payload", JSON.stringify(payload));
      if (selectedFile) {
        submissionPacket.set("file", selectedFile);
      }

      if (isSchoolMode) {
        attemptRequestIdRef.current ??= crypto.randomUUID();
        submissionPacket.set("request_id", attemptRequestIdRef.current);

        const result = await submitSchoolThesis(submissionPacket);
        if (result.error || !result.data) {
          throw new Error(
            result.error?.message || "Failed to submit school thesis",
          );
        }
        const successQuery =
          result.data.reviewStatus === "accepted"
            ? "?accepted=1"
            : result.data.reviewStatus === "for_review"
              ? "?submitted=1"
              : "";
        router.push(`/school/theses/${result.data.id}${successQuery}`);
        return;
      }

      if (selectedTeaser) submissionPacket.set("teaser", selectedTeaser);

      const result = await submitThesis(submissionPacket);
      if (result.error) {
        throw new Error(result.error.message || "Failed to submit thesis");
      }

      router.push("/home?submitted=1");
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "An unexpected error occurred";
      console.error("[upload] submission failed:", message);
      setSubmitError(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  const errorSteps =
    currentStep === TOTAL_STEPS
      ? Object.keys(errors)
          .map((field) => fieldStepMap[field] as number | undefined)
          .filter((s): s is number => s !== undefined)
          .concat(isPdfRequired && !selectedFile ? [6] : [])
      : [];

  return (
    <FormProvider {...methods}>
      <form
        onSubmit={handleFormSubmit}
        className="flex min-h-full flex-col bg-[var(--color-bg)]"
      >
        <p className="sr-only" role="status" aria-live="polite">
          {wizardStatus}
        </p>

        <div
          className={cn(
            "sticky top-0 z-30 border-b border-[var(--color-separator)] bg-[var(--color-bg)]/95 px-4 backdrop-blur-md",
            styles.headerEnter,
          )}
        >
          <button
            type="button"
            onClick={handleBackToHome}
            className="absolute left-6 top-1/2 hidden h-9 -translate-y-1/2 items-center gap-2 rounded-full border border-[var(--color-separator-mid)] px-3 text-sm font-semibold text-[var(--color-text-muted)] transition-colors hover:border-[var(--color-brand-bright)]/35 hover:bg-[var(--color-text)]/5 hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]/30 lg:inline-flex lg:left-10"
          >
            <ArrowLeft size={15} aria-hidden />
            Home
          </button>
          <Stepper
            steps={
              publicReleaseEnabled
                ? STEPS.map((step) =>
                    step.id === 2
                      ? { ...step, label: "Presentation & Publication" }
                      : step,
                  )
                : STEPS
            }
            currentStep={currentStep}
            completedSteps={completedSteps}
            errorSteps={errorSteps}
            onStepClick={handleStepClick}
          />
        </div>

        <div className="flex-1 px-4 pt-10 pb-24">
          <div
            key={animKey}
            className={cn(
              "w-full",
              animKey === 0
                ? styles.contentEnter
                : direction === "forward"
                  ? styles.stepForward
                  : styles.stepBackward,
            )}
          >
            {currentStep === 1 && (
              <StepStudyBasics publicReleaseEnabled={publicReleaseEnabled} />
            )}
            {currentStep === 2 && (
              <StepPublication publicReleaseEnabled={publicReleaseEnabled} />
            )}
            {currentStep === 3 && <StepPeople />}
            {currentStep === 4 && <StepContent />}
            {currentStep === 5 && <StepInsights />}
            {currentStep === 6 && (
              <StepUpload
                file={selectedFile}
                onChange={handleFileChange}
                error={fileError ?? undefined}
                teaser={selectedTeaser}
                onTeaserChange={handleTeaserChange}
                teaserError={teaserError ?? undefined}
                isPdfRequired={isPdfRequired}
                showTeaser={showTeaser}
                publicReleaseEnabled={publicReleaseEnabled}
                studyType={studyType}
              />
            )}
            {currentStep === 7 && (
              <StepReview
                publicReleaseEnabled={publicReleaseEnabled}
                onGoToStep={goToStep}
                selectedFile={selectedFile}
                teaserFile={selectedTeaser}
                onOpenSubmit={handleOpenSubmit}
                isPdfRequired={isPdfRequired}
                showTeaser={showTeaser}
              />
            )}
          </div>
        </div>

        <div
          className={cn(
            "sticky bottom-0 z-30 border-t border-[var(--color-separator-mid)] bg-[var(--color-bg)]/90 backdrop-blur-md",
            styles.footerEnter,
          )}
        >
          <div className="mx-auto flex max-w-[540px] items-center gap-3 px-4 py-3 sm:gap-4 sm:py-4">
            {currentStep < TOTAL_STEPS ? (
              <>
                <button
                  type="button"
                  onClick={handleBack}
                  disabled={currentStep === 1}
                  className="flex h-10 items-center gap-1 rounded-lg px-3 text-sm font-medium text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-surface-alt)] hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)] disabled:pointer-events-none disabled:opacity-35"
                >
                  <ChevronLeft size={14} aria-hidden />
                  Back
                </button>

                <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                  <div
                    className="flex items-center gap-1.5"
                    role="progressbar"
                    aria-label="Submission progress"
                    aria-valuenow={currentStep}
                    aria-valuemin={1}
                    aria-valuemax={TOTAL_STEPS}
                    aria-valuetext={`Step ${currentStep} of ${TOTAL_STEPS}`}
                  >
                    {Array.from({ length: TOTAL_STEPS - 1 }).map((_, i) => {
                      const seg = i + 1;
                      return (
                        <div
                          key={seg}
                          className={cn(
                            "h-1 rounded-full transition-[width,background-color] duration-200 motion-reduce:transition-none",
                            seg < currentStep
                              ? "w-4 bg-[var(--color-brand)]"
                              : seg === currentStep
                                ? "w-5 bg-[var(--color-brand-bright)]"
                                : "w-3 bg-[var(--color-separator-mid)]",
                          )}
                        />
                      );
                    })}
                  </div>
                  <span className="text-[11px] font-semibold uppercase tracking-widest text-[var(--color-text-muted)]">
                    Step {currentStep} of {TOTAL_STEPS}
                  </span>
                </div>

                <button
                  type="submit"
                  className="flex h-10 items-center gap-1.5 rounded-lg bg-[var(--color-brand)] px-5 text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-[var(--color-brand-bright)] motion-safe:active:translate-y-px motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]"
                >
                  Next
                  <ChevronRight size={14} aria-hidden />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => goToStep(1)}
                  className="flex h-10 items-center gap-1 rounded-lg px-3 text-sm font-medium text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-surface-alt)] hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]"
                >
                  <ChevronLeft size={14} aria-hidden />
                  Back to Step 1
                </button>

                <div className="flex-1" />

                <button
                  type="button"
                  onClick={handleOpenSubmit}
                  className="flex h-10 items-center gap-1.5 rounded-lg bg-[var(--color-brand)] px-5 text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-[var(--color-brand-bright)] motion-safe:active:translate-y-px motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]"
                >
                  {autoAcceptSubmission ? "Submit & approve" : "Submit Thesis"}
                  <ChevronRight size={14} aria-hidden />
                </button>
              </>
            )}
          </div>
        </div>
      </form>

      <ExitWarningDialog
        open={showExitWarning}
        onStay={() => setShowExitWarning(false)}
        onLeave={() => {
          setShowExitWarning(false);
          router.push(pendingExitHref);
        }}
      />

      <SubmitConfirmDialog
        open={showSubmitConfirm}
        onCancel={() => {
          setShowSubmitConfirm(false);
          setSubmitError(null);
        }}
        onConfirm={handleConfirmSubmit}
        isSubmitting={isSubmitting}
        error={submitError}
        autoAcceptSubmission={autoAcceptSubmission}
        publicReleaseEnabled={publicReleaseEnabled}
      />
    </FormProvider>
  );
}
