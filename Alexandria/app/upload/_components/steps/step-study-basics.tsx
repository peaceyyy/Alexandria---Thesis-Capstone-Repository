"use client";

import { useFormContext } from "react-hook-form";
import {
  type FormValues,
  DEPARTMENTS,
  getCurrentCalendarDate,
} from "@/lib/upload/schema";
import {
  StepWrapper,
  Field,
  FieldError,
  SelectInput,
  inputClass,
} from "./_helpers";
import { DatePicker } from "@/app/upload/_components/date-picker";
import { PublicAccessRequirements } from "@/components/thesis/study-guidance";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export function StepStudyBasics({
  publicReleaseEnabled = false,
}: {
  publicReleaseEnabled?: boolean;
}) {
  const {
    register,
    watch,
    setValue,
    formState: { errors },
  } = useFormContext<FormValues>();

  const studyType = watch("type_of_study");
  const proposalMilestone =
    studyType === "capstone" ? "Capstone 1" : "Thesis 1";
  const proposalApprovedOn = watch("proposal_approved_on");
  const milestoneField = publicReleaseEnabled
    ? "completed_on"
    : "publication_date";
  const milestoneDate = watch(milestoneField) ?? "";
  const today = getCurrentCalendarDate();

  return (
    <StepWrapper
      title="Study Basics"
      description="The foundational details of your thesis or capstone project."
    >
      {/* Title */}
      <Field label="Study Title" htmlFor="study-title" required>
        <input
          {...register("title")}
          id="study-title"
          type="text"
          placeholder="e.g. A Machine Learning Approach to Predictive Maintenance…"
          className={inputClass(!!errors.title)}
        />
        {errors.title && <FieldError>{errors.title.message}</FieldError>}
      </Field>

      {/* Department + Type of Study — side by side */}
      <div className="grid grid-cols-2 gap-4">
        <Field label="Department" htmlFor="department" required>
          <SelectInput
            {...register("department")}
            id="department"
            hasError={!!errors.department}
          >
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </SelectInput>
          {errors.department && (
            <FieldError>{errors.department.message}</FieldError>
          )}
        </Field>

        <Field label="Type of Study" htmlFor="type_of_study" required>
          <SelectInput
            {...register("type_of_study")}
            id="type_of_study"
            hasError={!!errors.type_of_study}
          >
            <option value="thesis">Thesis</option>
            <option value="capstone">Capstone</option>
          </SelectInput>
          {errors.type_of_study && (
            <FieldError>{errors.type_of_study.message}</FieldError>
          )}
        </Field>
      </div>

      <Field label="Progress" htmlFor="project_progress" required>
        <SelectInput
          {...register("project_progress")}
          id="project_progress"
          hasError={!!errors.project_progress}
        >
          <option value="in_progress">Work in progress</option>
          <option value="completed">Completed</option>
        </SelectInput>
        <p className="mt-1 text-xs text-[var(--color-text-muted)]">
          {publicReleaseEnabled ? (
            <>
              Work in progress means the proposal is approved and Thesis 2 or
              Capstone 2 is still underway, even if the final manuscript is
              finished. Completed means all course requirements, including the
              final defense, have been passed. Both are University only after
              review. Completed studies can become Public once the department
              verifies the{" "}
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      className="cursor-help rounded-sm font-medium text-[var(--color-text)] underline decoration-dotted underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-bright)]/60"
                    >
                      requirements for public access
                    </button>
                  }
                />
                <TooltipContent
                  side="bottom"
                  className="max-w-[300px] space-y-2 p-3 font-normal leading-relaxed"
                >
                  <p className="font-semibold">
                    When can a study become public?
                  </p>
                  <PublicAccessRequirements />
                </TooltipContent>
              </Tooltip>
              .
            </>
          ) : (
            `Work in progress is a ${proposalMilestone}-passed record for the DCISM community. Completed work can be published after review.`
          )}
        </p>
        {errors.project_progress && (
          <FieldError>{errors.project_progress.message}</FieldError>
        )}
      </Field>

      <Field
        label="Proposal Approval Date"
        required
        hint={`The date the ${proposalMilestone} proposal or document was approved.`}
      >
        <DatePicker
          label="proposal approval date"
          value={proposalApprovedOn}
          onChange={(val) =>
            setValue("proposal_approved_on", val, {
              shouldDirty: true,
              shouldValidate: true,
            })
          }
          max={today}
          error={!!errors.proposal_approved_on}
        />
        {errors.proposal_approved_on && (
          <FieldError>{errors.proposal_approved_on.message}</FieldError>
        )}
      </Field>

      {/* Completed records derive their repository year from the public milestone. */}
      {watch("project_progress") === "completed" && (
        <Field
          label={
            publicReleaseEnabled ? "Final Defense Date" : "Publication Date"
          }
          required={!publicReleaseEnabled}
          hint={
            publicReleaseEnabled
              ? "Optional. The date your final departmental defense was passed."
              : "The date your thesis was presented or formally published."
          }
        >
          <DatePicker
            label={
              publicReleaseEnabled ? "final defense date" : "publication date"
            }
            value={milestoneDate}
            clearable={publicReleaseEnabled}
            onChange={(val) =>
              setValue(milestoneField, val, {
                shouldDirty: true,
                shouldValidate: true,
              })
            }
            max={today}
            error={!!errors[milestoneField]}
          />

          {/* Derived year badge — appears once a valid date is chosen */}
          {milestoneDate && !errors[milestoneField] && (
            <p className="flex items-center gap-1.5 text-xs text-[var(--color-text-muted)] animate-in fade-in duration-200">
              <span className="text-[9px] font-semibold uppercase tracking-widest">
                Year
              </span>
              <span className="rounded-md border border-[var(--color-brand-bright)]/20 bg-[var(--color-brand-bright)]/8 px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--color-brand-bright)]">
                {milestoneDate.slice(0, 4)}
              </span>
              <span className="text-[var(--color-text-muted)] opacity-50">
                — automatically derived from date above
              </span>
            </p>
          )}

          {errors[milestoneField] && (
            <FieldError>{errors[milestoneField]?.message}</FieldError>
          )}
        </Field>
      )}
    </StepWrapper>
  );
}
