import { afterEach, describe, expect, it, vi } from "vitest";
import * as schemaModule from "./schema";
import { createThesisFormSchema, type FormValues } from "./schema";

function makeValidValues(overrides: Partial<FormValues> = {}): FormValues {
  return {
    title: "Automated Thesis Repository Access Control",
    abstract:
      "A comprehensive study of multi-tier academic progress and staff-verified public release workflows in departmental repositories.",
    department: "CS",
    type_of_study: "thesis",
    project_progress: "in_progress",
    proposal_approved_on: "2026-02-10",
    completed_on: "",
    conference_presented_on: "",
    research_areas: ["web_development"],
    authors: [
      {
        user_id: null,
        display_name: "Jane Researcher",
        contribution_role: "author",
        sort_order: 1,
      },
    ],
    tags: ["repository"],
    publication_date: "",
    publication_link: "",
    deployment_link: "",
    conference: "",
    recommendations: "Extend automated verification checks across future cohorts.",
    lessons_learned: ["Separate academic completion from public release approval."],
    ...overrides,
  };
}

describe("upload schema and step mapping", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("maps publication_date to step 1 when publicReleaseEnabled is false and step 2 when true", () => {
    const getFieldStepMap = (
      schemaModule as unknown as {
        getFieldStepMap?: (publicReleaseEnabled?: boolean) => Record<string, number>;
      }
    ).getFieldStepMap;

    expect(typeof getFieldStepMap).toBe("function");
    expect(getFieldStepMap!(false).publication_date).toBe(1);
    expect(getFieldStepMap!(true).publication_date).toBe(2);
    expect(getFieldStepMap!(true).completed_on).toBe(1);
  });

  it("requires publication_date, publication_link, and conference for completed work when publicReleaseEnabled is false", () => {
    const result = createThesisFormSchema(false).safeParse(
      makeValidValues({
        project_progress: "completed",
        publication_date: "",
        publication_link: "",
        conference: "",
      }),
    );

    expect(result.success).toBe(false);
    const paths = result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
    expect(paths).toContain("publication_date");
    expect(paths).toContain("publication_link");
    expect(paths).toContain("conference");
  });

  it("ignores hidden completion and publication drafts when project_progress is switched back to in_progress", () => {
    const result = createThesisFormSchema(true).safeParse(
      makeValidValues({
        project_progress: "in_progress",
        completed_on: "2099-12-31",
        conference_presented_on: "not-a-date",
        publication_date: "2099-12-31",
        publication_link: "not-a-valid-url",
        deployment_link: "not-a-valid-url",
      }),
    );

    expect(result.success).toBe(true);
  });

  it("ignores hidden conference_presented_on drafts when study type is switched to capstone", () => {
    const result = createThesisFormSchema(true).safeParse(
      makeValidValues({
        type_of_study: "capstone",
        project_progress: "completed",
        completed_on: "2026-05-01",
        conference_presented_on: "not-a-date",
        deployment_link: "https://capstone.example.org",
      }),
    );

    expect(result.success).toBe(true);
  });

  it("rejects final defense or conference presentation dates earlier than proposal approval", () => {
    const result = createThesisFormSchema(true).safeParse(
      makeValidValues({
        type_of_study: "thesis",
        project_progress: "completed",
        proposal_approved_on: "2026-06-01",
        completed_on: "2026-05-01",
        conference_presented_on: "2026-04-15",
      }),
    );

    expect(result.success).toBe(false);
    const paths = result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
    expect(paths).toContain("completed_on");
    expect(paths).toContain("conference_presented_on");
  });

  it("evaluates the current Asia/Manila calendar date dynamically at validation time", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-03-15T04:00:00Z"));

    const result = createThesisFormSchema(true).safeParse(
      makeValidValues({
        project_progress: "completed",
        proposal_approved_on: "2027-01-10",
        completed_on: "2027-03-15",
      }),
    );

    expect(result.success).toBe(true);
  });

  it("allows completed work without final defense or conference presentation dates when publicReleaseEnabled is true", () => {
    const result = createThesisFormSchema(true).safeParse(
      makeValidValues({
        type_of_study: "thesis",
        project_progress: "completed",
        proposal_approved_on: "2026-01-10",
        completed_on: "",
        conference_presented_on: "",
      }),
    );

    expect(result.success).toBe(true);
  });
});
