import { describe, expect, it } from "vitest";
import {
  isStrongPassword,
  isUscEmail,
  normalizeEmail,
  validateLoginInput,
  validateRegistrationInput,
} from "./auth-validation";

describe("auth-validation helpers", () => {
  it("normalizes and validates @usc.edu.ph emails across roles", () => {
    expect(normalizeEmail("  Faculty@USC.EDU.PH ")).toBe("faculty@usc.edu.ph");
    expect(isUscEmail("student@usc.edu.ph")).toBe(true);
    expect(isUscEmail("Professor@USC.EDU.PH")).toBe(true);
    expect(isUscEmail("alumni@gmail.com")).toBe(false);
  });

  it("enforces all five strong password rules", () => {
    expect(isStrongPassword("Password1!")).toBe(true);
    expect(isStrongPassword("password123")).toBe(false);
    expect(isStrongPassword("Short1!")).toBe(false);
  });
});

describe("validateLoginInput", () => {
  it("requires a USC email and password", () => {
    expect(
      validateLoginInput({ email: "user@gmail.com", password: "" }),
    ).toEqual({
      email: "Use your @usc.edu.ph email address.",
      password: "Enter your password.",
    });
  });
});

describe("validateRegistrationInput", () => {
  it("validates every required registration field without usc_id", () => {
    expect(
      validateRegistrationInput({
        profile_name: "",
        email: "user@gmail.com",
        affiliation: "",
        password: "password",
        confirm_password: "different",
      }),
    ).toEqual({
      profile_name: "Enter your full name.",
      email: "Use your @usc.edu.ph email address.",
      affiliation: "Select your USC affiliation.",
      password: "Password must meet all strength requirements.",
      confirm_password: "Passwords do not match.",
    });
  });

  it.each(["student", "professor", "alumni"] as const)(
    "accepts valid @usc.edu.ph registration input for %s",
    (affiliation) => {
      expect(
        validateRegistrationInput({
          profile_name: "Alexandria Member",
          email: "Member@USC.EDU.PH",
          affiliation,
          password: "Password1!",
          confirm_password: "Password1!",
        }),
      ).toEqual({});
    },
  );
});
