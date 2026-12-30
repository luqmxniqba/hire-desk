import type { Locale } from "@/i18n/config";

export type Session = {
  userId: string;
  sessionId: string;
  email: string;
  aal: "aal1" | "aal2";
  /** The account has two-step sign-in, whether or not this session has completed it. */
  hasSecondFactor: boolean;
  /** When this session last gave a code from an authenticator app. Null when it hasn't. */
  secondStepAt: Date | null;
};

/**
 * Everything the application asks of an authentication service. Two implementations: Supabase
 * Auth for live use, and a local stand-in for the demonstration and the test suite.
 *
 * Refusals are DomainErrors. No method reveals whether an email address has an account.
 */
export interface AuthProvider {
  /** The current session from the request's cookies, verified. Null when signed out. */
  session(): Promise<Session | null>;

  signUp(input: { email: string; password: string; locale: Locale }): Promise<void>;
  /** The password becomes the account's, whoever chose one for this address before. */
  confirmSignUp(input: { email: string; code: string; password: string }): Promise<{ userId: string }>;
  resendSignUpCode(input: { email: string; locale: Locale }): Promise<void>;

  signIn(input: { email: string; password: string }): Promise<{ userId: string; needsSecondFactor: boolean }>;
  passSecondFactor(code: string): Promise<void>;
  signOut(): Promise<void>;
  signOutEverywhereElse(): Promise<void>;

  requestReset(input: { email: string; locale: Locale }): Promise<void>;
  reset(input: { email: string; code: string; password: string }): Promise<{ userId: string }>;

  checkPassword(password: string): Promise<boolean>;
  changePassword(input: { current: string; password: string }): Promise<void>;
  requestEmailChange(input: { email: string; locale: Locale }): Promise<void>;
  confirmEmailChange(input: { email: string; code: string }): Promise<void>;

  startSecondFactor(): Promise<{ uri: string; secret: string }>;
  confirmSecondFactor(code: string): Promise<void>;
  removeSecondFactor(userId: string): Promise<void>;

  /** Ends every session a person has, for example when their account is closed. */
  endAllSessions(userId: string): Promise<void>;
}
