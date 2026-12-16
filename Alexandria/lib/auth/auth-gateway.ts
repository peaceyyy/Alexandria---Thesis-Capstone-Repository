import type {
  CurrentUser,
  RegisterPayload,
  RegisterResult,
  ResendVerificationResult,
  ServiceResult,
} from "./auth-contract";
import {
  clearSessionAction,
  loginAction,
  registerAction,
  resendVerificationAction,
} from "./actions";

export type AuthGateway = {
  login(email: string, password: string): Promise<ServiceResult<CurrentUser>>;
  clearSession(): Promise<ServiceResult<null>>;
  registerMember(
    payload: RegisterPayload,
  ): Promise<ServiceResult<RegisterResult>>;
  resendVerification(
    email: string,
  ): Promise<ServiceResult<ResendVerificationResult>>;
};

export const authGateway: AuthGateway = {
  login: loginAction,
  clearSession: clearSessionAction,
  registerMember: registerAction,
  resendVerification: resendVerificationAction,
};
