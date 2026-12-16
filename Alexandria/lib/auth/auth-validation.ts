import type {
  Affiliation,
  FieldErrors,
  LoginInput,
  RegistrationFormInput,
} from "./auth-contract";

const VALID_AFFILIATIONS: ReadonlySet<string> = new Set<Affiliation>([
  "student",
  "alumni",
  "professor",
]);

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isUscEmail(email: string): boolean {
  return /^[^\s@]+@usc\.edu\.ph$/i.test(email.trim());
}

export function isValidAffiliation(value: string): value is Affiliation {
  return VALID_AFFILIATIONS.has(value);
}

export function getPasswordRequirements(password: string) {
  return [
    { id: "length", label: "At least 8 characters", met: password.length >= 8 },
    { id: "upper", label: "One uppercase letter", met: /[A-Z]/.test(password) },
    { id: "lower", label: "One lowercase letter", met: /[a-z]/.test(password) },
    { id: "number", label: "One number", met: /[0-9]/.test(password) },
    {
      id: "special",
      label: "One special character",
      met: /[^A-Za-z0-9]/.test(password),
    },
  ] as const;
}

export function isStrongPassword(password: string): boolean {
  return getPasswordRequirements(password).every((rule) => rule.met);
}

export function validateLoginInput(
  input: LoginInput,
): FieldErrors<LoginInput> {
  const errors: FieldErrors<LoginInput> = {};

  if (!isUscEmail(input.email)) {
    errors.email = "Use your @usc.edu.ph email address.";
  }
  if (!input.password) {
    errors.password = "Enter your password.";
  }

  return errors;
}

export function validateRegistrationInput(
  input: RegistrationFormInput,
): FieldErrors<RegistrationFormInput> {
  const errors: FieldErrors<RegistrationFormInput> = {};

  if (input.profile_name.trim().length < 2) {
    errors.profile_name = "Enter your full name.";
  }
  if (!isUscEmail(input.email)) {
    errors.email = "Use your @usc.edu.ph email address.";
  }
  if (!isValidAffiliation(input.affiliation)) {
    errors.affiliation = "Select your USC affiliation.";
  }
  const pw = input.password;
  if (pw.length < 8) {
    errors.password = "Use at least 8 characters.";
  } else if (!isStrongPassword(pw)) {
    errors.password = "Password must meet all strength requirements.";
  }
  if (input.confirm_password !== input.password) {
    errors.confirm_password = "Passwords do not match.";
  }

  return errors;
}
