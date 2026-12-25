import { describe, expect, it } from "vitest";
import {
  cleanPastedProse,
  hasBulletFormat,
  hasListMarkers,
  inspectPastedText,
  normalizePdfText,
  parseBulletItems,
  parseStoredBullets,
  serializeBulletItems,
} from "./format-pasted-text";

describe("normalizePdfText", () => {
  it("rejoins hyphenated line wraps without altering inline hyphens", () => {
    const input = "A real-time archi-\ntecture for uni-\nversity traffic.\r\n";
    const result = normalizePdfText(input);

    expect(result.text).toBe("A real-time architecture for university traffic.\n");
    expect(result.rejoinedHyphens).toBe(2);
  });

  it("replaces non-breaking and zero-width spaces", () => {
    const result = normalizePdfText("hello\u00A0\u200Bworld   test\uFEFF");
    expect(result.text).toBe("hello world test");
  });
});

describe("cleanPastedProse", () => {
  it("joins soft column wraps while preserving blank-line paragraphs", () => {
    const input = [
      "This study presents a real-time archi-",
      "tecture for anomaly detection.",
      "",
      "We evaluated our prototype",
      "on DCISM lab routers.",
    ].join("\n");

    const result = cleanPastedProse(input);

    expect(result.changed).toBe(true);
    expect(result.rejoinedHyphens).toBe(1);
    expect(result.joinedBreaks).toBe(1);
    expect(result.text).toBe(
      "This study presents a real-time architecture for anomaly detection.\n\nWe evaluated our prototype on DCISM lab routers.",
    );
  });

  it("reports unchanged when text is already clean", () => {
    const input = "Already clean paragraph text.";
    const result = cleanPastedProse(input);
    expect(result.changed).toBe(false);
    expect(result.joinedBreaks).toBe(0);
    expect(result.rejoinedHyphens).toBe(0);
  });
});

describe("bullet helpers", () => {
  it("detects common PDF bullet and numbered list markers", () => {
    expect(hasListMarkers("• First item")).toBe(true);
    expect(hasListMarkers("▪ First item")).toBe(true);
    expect(hasListMarkers("– First item")).toBe(true);
    expect(hasListMarkers("1) First item")).toBe(true);
    expect(hasListMarkers("Plain paragraph text.")).toBe(false);
  });

  it("parses wrapped PDF bullets and merges continuation lines", () => {
    const input = [
      "• Expand the dataset across",
      "  multiple semesters.",
      "▪ Integrate alert over-",
      "  flow throttling.",
      "3) Run a usability study.",
    ].join("\n");

    const result = parseBulletItems(input);

    expect(result.mode).toBe("list");
    expect(result.items).toEqual([
      "Expand the dataset across multiple semesters.",
      "Integrate alert overflow throttling.",
      "Run a usability study.",
    ]);
    expect(result.joinedLines).toBe(1);
    expect(result.rejoinedHyphens).toBe(1);
  });

  it("splits plain prose into bullets while protecting academic abbreviations and decimals", () => {
    const input =
      "Test on more traffic (e.g. spikes over 4.5% error rate). Follow Santos et al. in Section II. Add checks as shown in Fig. 1.";

    const result = parseBulletItems(input);

    expect(result.mode).toBe("prose");
    expect(result.items).toEqual([
      "Test on more traffic (e.g. spikes over 4.5% error rate).",
      "Follow Santos et al. in Section II.",
      "Add checks as shown in Fig. 1.",
    ]);
  });

  it("round-trips serialized canonical bullets accurately", () => {
    const items = ["Add more training data.", "Improve logging."];
    const serialized = serializeBulletItems(items);

    expect(serialized).toBe("• Add more training data.\n• Improve logging.");
    expect(hasBulletFormat(serialized)).toBe(true);
    expect(parseStoredBullets(serialized)).toEqual(items);
  });

  it("ignores blank entries when serializing", () => {
    expect(serializeBulletItems(["First", "   ", "Second"])).toBe(
      "• First\n• Second",
    );
  });

  it("summarizes fixable PDF wraps and bullet markers for contextual UI", () => {
    expect(inspectPastedText("")).toEqual({
      singleLineBreaks: 0,
      hyphenWraps: 0,
      bulletLines: 0,
      hasFixableBreaks: false,
      hasListMarkers: false,
    });

    expect(inspectPastedText("archi-\ntecture\nnext line\n\nnew para")).toEqual({
      singleLineBreaks: 2,
      hyphenWraps: 1,
      bulletLines: 0,
      hasFixableBreaks: true,
      hasListMarkers: false,
    });

    expect(inspectPastedText("• One\n▪ Two\n3) Three")).toEqual({
      singleLineBreaks: 2,
      hyphenWraps: 0,
      bulletLines: 3,
      hasFixableBreaks: true,
      hasListMarkers: true,
    });
  });
});
