import { describe, expect, it } from "vitest";
import {
  getPostAuthDestination,
  sanitizePostVerifyPath,
  withVerifiedFlag,
} from "./auth-routing";

describe("getPostAuthDestination", () => {
  it("sends members to the repository", () => {
    expect(getPostAuthDestination("member")).toBe("/home");
  });

  it.each(["moderator", "admin"] as const)(
    "sends %s to the repository home",
    (role) => {
      expect(getPostAuthDestination(role)).toBe("/home");
    },
  );

  it("sends a newly registered account to the thesis preview", () => {
    expect(getPostAuthDestination()).toBe("/home");
  });
});

describe("sanitizePostVerifyPath", () => {
  it("accepts safe relative paths and strips external redirect targets", () => {
    expect(sanitizePostVerifyPath("/home?tab=all")).toBe("/home?tab=all");
    expect(sanitizePostVerifyPath("//evil.example/phish")).toBe("/home");
    expect(sanitizePostVerifyPath("https://evil.example/phish")).toBe("/home");
    expect(
      sanitizePostVerifyPath(
        "https://alexandria-staging.dcism.org/upload",
        "/home",
        "https://alexandria-staging.dcism.org",
      ),
    ).toBe("/upload");
  });

  it("adds verified=1 cleanly without clobbering existing query params", () => {
    expect(withVerifiedFlag("/home")).toBe("/home?verified=1");
    expect(withVerifiedFlag("/home?tab=recent")).toBe("/home?tab=recent&verified=1");
  });
});
