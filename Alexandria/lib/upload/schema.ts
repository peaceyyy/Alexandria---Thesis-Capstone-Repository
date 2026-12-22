import * as z from "zod";
import { DEPARTMENTS } from "@/lib/domain/departments";
import { RESEARCH_AREA_IDS, RESEARCH_AREAS } from "@/lib/domain/research-areas";
import { PROJECT_PROGRESS_VALUES } from "@/lib/domain/progress-policy";
import {
  getCurrentCalendarDate,
  isValidCalendarDate,
  isValidHttpUrl,
} from "@/lib/upload/submission-validation";

export { DEPARTMENTS, RESEARCH_AREAS, getCurrentCalendarDate };

export const authorSchema = z.object({
  user_id: z.string().nullable(),
  display_name: z.string().min(2, "Please enter the person's full name (not abbreviated)"),
  contribution_role: z.enum(["author", "adviser"]),
  sort_order: z.number().min(1),
});

export function createThesisFormSchema(publicReleaseEnabled = false) {
  return z
    .object({
      title: z.string().min(5, "Title must be at least 5 characters"),
      abstract: z.string().min(50, "Abstract must be at least 50 characters"),
      department: z.enum(DEPARTMENTS, "Department must be CS, IT, or IS."),
      type_of_study: z.enum(["thesis", "capstone"]),
      project_progress: z.enum(PROJECT_PROGRESS_VALUES),
      proposal_approved_on: z.iso.date("Proposal approval date is required"),
      completed_on: z.string().optional(),
      conference_presented_on: z.string().optional(),
      research_areas: z
        .array(z.enum(RESEARCH_AREA_IDS))
        .min(1, "Select at least one research area"),
      authors: z.array(authorSchema).min(1, "At least one author is required"),
      tags: z.array(z.string().min(1)).min(1, "Add at least one keyword"),
      publication_date: z.string().optional(),
      publication_link: z.string().optional(),
      deployment_link: z.string().optional(),
      conference: z.string(),
      recommendations: z.string().min(10, "Recommendations must be at least 10 characters"),
      lessons_learned: z.array(z.string().min(1)).min(1, "Add at least one lesson learned"),
    })
    .superRefine((data, context) => {
      const today = getCurrentCalendarDate();
      const hasValidProposalDate = isValidCalendarDate(data.proposal_approved_on);

      if (hasValidProposalDate && data.proposal_approved_on > today) {
        context.addIssue({
          code: "custom",
          path: ["proposal_approved_on"],
          message: "Proposal approval date cannot be later than today",
        });
      }

      if (data.project_progress !== "completed") {
        return;
      }

      if (publicReleaseEnabled) {
        if (!data.completed_on) {
          context.addIssue({
            code: "custom",
            path: ["completed_on"],
            message: "Final defense date is required for completed work",
          });
        } else if (!isValidCalendarDate(data.completed_on)) {
          context.addIssue({
            code: "custom",
            path: ["completed_on"],
            message: "Use a valid final defense date",
          });
        } else {
          if (data.completed_on > today) {
            context.addIssue({
              code: "custom",
              path: ["completed_on"],
              message: "Date cannot be later than today",
            });
          }
          if (hasValidProposalDate && data.completed_on < data.proposal_approved_on) {
            context.addIssue({
              code: "custom",
              path: ["completed_on"],
              message: "Final defense date cannot be earlier than the proposal approval date",
            });
          }
        }

        if (data.type_of_study === "thesis" && data.conference_presented_on) {
          if (!isValidCalendarDate(data.conference_presented_on)) {
            context.addIssue({
              code: "custom",
              path: ["conference_presented_on"],
              message: "Use a valid conference presentation date",
            });
          } else {
            if (data.conference_presented_on > today) {
              context.addIssue({
                code: "custom",
                path: ["conference_presented_on"],
                message: "Date cannot be later than today",
              });
            }
            if (hasValidProposalDate && data.conference_presented_on < data.proposal_approved_on) {
              context.addIssue({
                code: "custom",
                path: ["conference_presented_on"],
                message: "Conference presentation date cannot be earlier than the proposal approval date",
              });
            }
          }
        }

        if (data.publication_date) {
          if (!isValidCalendarDate(data.publication_date)) {
            context.addIssue({
              code: "custom",
              path: ["publication_date"],
              message: "Use a valid publication date",
            });
          } else if (data.publication_date > today) {
            context.addIssue({
              code: "custom",
              path: ["publication_date"],
              message: "Date cannot be later than today",
            });
          }
        }

        if (data.publication_link && !isValidHttpUrl(data.publication_link)) {
          context.addIssue({
            code: "custom",
            path: ["publication_link"],
            message: "Use a valid publication URL",
          });
        }
      } else {
        if (!data.publication_date) {
          context.addIssue({
            code: "custom",
            path: ["publication_date"],
            message: "Publication date is required for completed work",
          });
        } else if (!isValidCalendarDate(data.publication_date)) {
          context.addIssue({
            code: "custom",
            path: ["publication_date"],
            message: "Use a valid publication date",
          });
        } else if (data.publication_date > today) {
          context.addIssue({
            code: "custom",
            path: ["publication_date"],
            message: "Publication date cannot be later than today",
          });
        }

        if (!data.publication_link) {
          context.addIssue({
            code: "custom",
            path: ["publication_link"],
            message: "Publication link is required for completed work",
          });
        } else if (!isValidHttpUrl(data.publication_link)) {
          context.addIssue({
            code: "custom",
            path: ["publication_link"],
            message: "Use a valid publication URL",
          });
        }

        if (!data.conference.trim()) {
          context.addIssue({
            code: "custom",
            path: ["conference"],
            message: "Conference or venue is required for completed work",
          });
        }
      }

      if (data.deployment_link) {
        if (data.type_of_study !== "capstone") {
          context.addIssue({
            code: "custom",
            path: ["deployment_link"],
            message: "Only capstones may include a deployment link.",
          });
        } else if (!isValidHttpUrl(data.deployment_link)) {
          context.addIssue({
            code: "custom",
            path: ["deployment_link"],
            message: "Use a valid deployment URL",
          });
        }
      }
    });
}

export const formSchema = createThesisFormSchema();

export type FormValues = z.infer<typeof formSchema>;

/** Maps each form field name to the wizard step it lives on (1-indexed). */
export function getFieldStepMap(publicReleaseEnabled = false): Record<string, number> {
  return {
    title: 1,
    department: 1,
    type_of_study: 1,
    project_progress: 1,
    proposal_approved_on: 1,
    completed_on: 1,
    conference_presented_on: 2,
    publication_date: publicReleaseEnabled ? 2 : 1,
    conference: 2,
    publication_link: 2,
    deployment_link: 2,
    authors: 3,
    abstract: 4,
    research_areas: 4,
    tags: 4,
    recommendations: 5,
    lessons_learned: 5,
  };
}

export const FIELD_STEP_MAP: Record<string, number> = getFieldStepMap(false);

export const STEPS = [
  { id: 1, label: "Basics" },
  { id: 2, label: "Publication" },
  { id: 3, label: "People" },
  { id: 4, label: "Details" },
  { id: 5, label: "Insights" },
  { id: 6, label: "Upload" },
  { id: 7, label: "Review" },
] as const;
