import { describe, expect, it } from "vitest";
import { formatApa7AuthorName, formatApa7Citation } from "./citation";

describe("formatApa7AuthorName", () => {
  it("formats first middle last names into Last, F. M.", () => {
    expect(formatApa7AuthorName("Juan Miguel Santos")).toBe("Santos, J. M.");
  });

  it("handles names already in Last, First Middle order", () => {
    expect(formatApa7AuthorName("Reyes, Ana Marie")).toBe("Reyes, A. M.");
  });

  it("preserves hyphenated first names", () => {
    expect(formatApa7AuthorName("Jean-Luc Picard")).toBe("Picard, J.-L.");
  });
});

describe("formatApa7Citation", () => {
  it("formats a thesis with multiple authors and excludes advisers", () => {
    const result = formatApa7Citation(
      {
        title: "Adaptive Thesis Discovery Using Vector Search.",
        year: 2026,
        study_type: "thesis",
        authors: [
          { display_name: "Ana Reyes", contribution_role: "author", sort_order: 2 },
          { display_name: "Dr. Adviser Name", contribution_role: "adviser", sort_order: 1 },
          { display_name: "Ben Cruz", contribution_role: "author", sort_order: 1 },
        ],
      },
      { url: "https://alexandria.usc.edu.ph/theses/12-adaptive" },
    );

    expect(result.plainText).toBe(
      "Cruz, B., & Reyes, A. (2026). Adaptive Thesis Discovery Using Vector Search [Undergraduate thesis, University of San Carlos]. Alexandria — DCISM Thesis Repository. https://alexandria.usc.edu.ph/theses/12-adaptive",
    );
    expect(result.html).toContain(
      "<em>Adaptive Thesis Discovery Using Vector Search</em>",
    );
  });

  it("uses Capstone project label and falls back to title-first when no authors exist", () => {
    const result = formatApa7Citation({
      title: "Campus Queue Tracker",
      year: 2025,
      study_type: "capstone",
      authors: [],
    });

    expect(result.plainText).toBe(
      "Campus Queue Tracker [Capstone project, University of San Carlos]. (2025). Alexandria — DCISM Thesis Repository.",
    );
  });

  it("uses ellipsis for more than 20 authors per APA 7th rules", () => {
    const authors = Array.from({ length: 22 }, (_, index) => ({
      display_name: `First Author${index + 1}`,
      contribution_role: "author" as const,
      sort_order: index + 1,
    }));

    const result = formatApa7Citation({
      title: "Large Team Study",
      year: 2026,
      authors,
    });

    expect(result.plainText).toContain("Author19, F., . . . Author22, F.");
    expect(result.plainText).not.toContain("Author20");
  });
});
