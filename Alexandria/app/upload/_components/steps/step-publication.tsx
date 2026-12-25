"use client";

import { useFormContext } from "react-hook-form";
import { type FormValues, getCurrentCalendarDate } from "@/lib/upload/schema";
import { DatePicker } from "@/app/upload/_components/date-picker";
import { StepWrapper, Field, FieldError, inputClass } from "./_helpers";

export function StepPublication({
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
  const projectProgress = watch("project_progress");
  const conferencePresentedOn = watch("conference_presented_on") ?? "";
  const publicationDate = watch("publication_date") ?? "";
  const today = getCurrentCalendarDate();

  return (
    <StepWrapper
      title={
        publicReleaseEnabled
          ? "Presentation & Publication"
          : "Publication Details"
      }
      description={
        publicReleaseEnabled
          ? "Moderators will verify the provided information when considering this completed study for public access."
          : projectProgress === "completed"
            ? "Completed work needs its public presentation or publication details before staff can approve it."
            : "Publication details are added when this Thesis 1-passed work is completed."
      }
    >
      {projectProgress !== "completed" ? (
        <p className="rounded-lg border border-[var(--color-separator)] bg-[var(--color-surface-alt)] p-4 text-sm leading-6 text-[var(--color-text-muted)]">
          {publicReleaseEnabled
            ? "This work is in progress. Its available PDF will be kept University only until our moderators review it."
            : "This work is in progress. Its available PDF will be visible only to approved, signed-in DCISM community accounts after staff review."}
        </p>
      ) : (
        <>
          {/* Conference */}
          {(!publicReleaseEnabled || studyType === "thesis") && (
            <Field
              label="Conference"
              required={!publicReleaseEnabled}
              hint="The conference, symposium, or event where this thesis was presented."
            >
              <input
                {...register("conference")}
                type="text"
                placeholder="e.g. International Conference on Computer Science 2024"
                className={inputClass(!!errors.conference)}
              />
              {errors.conference && (
                <FieldError>{errors.conference.message}</FieldError>
              )}
            </Field>
          )}
          {publicReleaseEnabled && studyType === "thesis" && (
            <Field
              label="Conference Presentation Date"
              hint="The actual presentation date, if it has already taken place."
            >
              <DatePicker
                label="conference presentation date"
                clearable
                value={conferencePresentedOn}
                onChange={(val) =>
                  setValue("conference_presented_on", val, {
                    shouldDirty: true,
                    shouldValidate: true,
                  })
                }
                max={today}
                error={!!errors.conference_presented_on}
              />
              {errors.conference_presented_on && (
                <FieldError>
                  {errors.conference_presented_on.message}
                </FieldError>
              )}
            </Field>
          )}
          {publicReleaseEnabled && (
            <Field
              label="Publication Date"
              hint="Optional date of formal publication. Presenting at a conference does not mean immediate publication — leave this blank until proceedings or a journal issue is officially out."
            >
              <DatePicker
                label="publication date"
                clearable
                value={publicationDate}
                onChange={(val) =>
                  setValue("publication_date", val, {
                    shouldDirty: true,
                    shouldValidate: true,
                  })
                }
                max={today}
                error={!!errors.publication_date}
              />
              {errors.publication_date && (
                <FieldError>{errors.publication_date.message}</FieldError>
              )}
            </Field>
          )}

          {/* Publication Link */}
          <Field
            label="Publication Link"
            required={!publicReleaseEnabled}
            hint="A public URL to the thesis proceedings, journal, or official publication."
          >
            <input
              {...register("publication_link")}
              type="url"
              placeholder="https://…"
              className={inputClass(!!errors.publication_link)}
            />
            {errors.publication_link && (
              <FieldError>{errors.publication_link.message}</FieldError>
            )}
          </Field>

          <div
            className={[
              "grid overflow-hidden transition-[grid-template-rows,opacity,margin] duration-200 ease-out",
              studyType === "capstone"
                ? "mt-5 grid-rows-[1fr] opacity-100"
                : "mt-0 grid-rows-[0fr] opacity-0",
            ].join(" ")}
            aria-hidden={studyType !== "capstone"}
          >
            <div className="min-h-0">
              <Field
                label="Deployment Link"
                hint="Optional. A public URL where readers can open the deployed capstone system."
              >
                <input
                  {...register("deployment_link")}
                  type="url"
                  placeholder="https://…"
                  disabled={studyType !== "capstone"}
                  className={inputClass(!!errors.deployment_link)}
                />
                {errors.deployment_link && (
                  <FieldError>{errors.deployment_link.message}</FieldError>
                )}
              </Field>
            </div>
          </div>
        </>
      )}
    </StepWrapper>
  );
}
