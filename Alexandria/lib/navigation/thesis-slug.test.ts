import { describe, expect, it } from "vitest";
import {
  buildThesisPath,
  parseThesisIdParam,
  slugifyThesisTitle,
} from "./thesis-slug";

describe("thesis-slug", () => {
  it("slugifies titles safely and trims overly long slugs on word boundaries", () => {
    expect(slugifyThesisTitle("Automated Blast Cell Detection!")).toBe(
      "automated-blast-cell-detection",
    );
    expect(slugifyThesisTitle("Café & Study: Ñ")).toBe("cafe-study-n");
    expect(slugifyThesisTitle("!!!")).toBe("");

    const longSlug = slugifyThesisTitle(
      "A Turn-Level Semantic Evaluation Framework for Context Retention in Multi-Turn Filipino and Cebuano Large Language Models With Extended Benchmarking Across Real-World Academic Research Conversations and Evaluation Protocols",
    );
    expect(longSlug.length).toBeLessThanOrEqual(200);
    expect(longSlug.endsWith("-")).toBe(false);
  });

  it("builds id-slug paths and falls back to plain id when title slug is empty", () => {
    expect(buildThesisPath("/school/theses", 42, "My Study Title")).toBe(
      "/school/theses/42-my-study-title",
    );
    expect(buildThesisPath("/theses/", 7, "...")).toBe("/theses/7");
  });

  it("parses valid numeric and id-slug params and rejects malformed values", () => {
    expect(parseThesisIdParam("42")).toBe(42);
    expect(parseThesisIdParam("42-my-study-title")).toBe(42);
    expect(parseThesisIdParam("42abc")).toBeNull();
    expect(parseThesisIdParam("0-foo")).toBeNull();
    expect(parseThesisIdParam("-5")).toBeNull();
    expect(parseThesisIdParam("abc")).toBeNull();
  });
});
