import type { Affiliation } from "../services/types";

export type {
  Affiliation,
  CurrentUser,
  RegisterPayload,
  ServiceError,
  ServiceResult,
  UserRole,
} from "../services/types";

export type LoginInput = {
  email: string;
  password: string;
};

export type RegistrationFormInput = {
  profile_name: string;
  email: string;
  affiliation: Affiliation | "";
  password: string;
  confirm_password: string;
};

export type RegisterResult = {
  id: string;
  email: string;
  requiresEmailVerification: boolean;
};

export type ResendVerificationResult = {
  email: string;
};

export type FieldErrors<T> = Partial<Record<keyof T, string>>;
