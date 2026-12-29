import "server-only";
import type { AuthError } from "@supabase/supabase-js";
import { asSystem, call, sql } from "@/server/db";
import { DomainError } from "@/server/errors";
import { supabaseAdmin, supabaseForRequest, supabaseThrowaway } from "./supabase-client";
import type { AuthProvider } from "./types";

/** Maps the service's error codes to ours, and never repeats its wording to the visitor. */
function refuse(error: AuthError): never {
  switch (error.code) {
    case "invalid_credentials":
      throw new DomainError("invalid_credentials");
    case "email_not_confirmed":
      throw new DomainError("email_unconfirmed");
    case "otp_expired":
      throw new DomainError("code_expired");
    case "otp_disabled":
    case "mfa_verification_failed":
    case "mfa_verification_rejected":
      throw new DomainError("code_invalid");
    case "weak_password":
      throw new DomainError("password_common");
    case "same_password":
      throw new DomainError("password_reused");
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      throw new DomainError("too_many_attempts", "60");
    case "session_not_found":
    case "refresh_token_not_found":
      throw new DomainError("signed_out");
    default:
      console.error("[auth]", error.status, error.code, error.message);
      throw new DomainError("unexpected");
  }
}

const verifiedFactor = async () => {
  const supabase = await supabaseForRequest();
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) refuse(error);
  return { supabase, factor: data.totp[0] ?? null, all: data.all };
};

export const supabaseAuth: AuthProvider = {
  async session() {
    const supabase = await supabaseForRequest();
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (!claims?.sub || typeof claims.session_id !== "string" || !claims.email) return null;
    const userId = claims.sub;
    const sessionId = claims.session_id;
    // A valid token is not enough: the session behind it may have been ended from another device.
    const state = await asSystem(async (tx) => ({
      live: await call<boolean>(tx, sql`app.session_is_live(${userId}::uuid, ${sessionId}::uuid)`),
      factor: await call<boolean>(tx, sql`app.has_second_factor(${userId}::uuid)`),
    }));
    if (!state.live) return null;
    return {
      userId,
      sessionId,
      email: claims.email,
      aal: claims.aal === "aal2" ? "aal2" : "aal1",
      hasSecondFactor: state.factor,
    };
  },

  async signUp({ email, password, locale }) {
    const supabase = await supabaseForRequest();
    const { error } = await supabase.auth.signUp({ email, password, options: { data: { locale } } });
    // An address that already has an account gets the same answer as a new one.
    if (error && error.code !== "user_already_exists") refuse(error);
  },

  async confirmSignUp({ email, code }) {
    const supabase = await supabaseForRequest();
    const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
    if (error) refuse(error);
    if (!data.user) throw new DomainError("code_invalid");
    return { userId: data.user.id };
  },

  async resendSignUpCode({ email }) {
    const supabase = await supabaseForRequest();
    const { error } = await supabase.auth.resend({ email, type: "signup" });
    if (error?.code === "over_email_send_rate_limit") refuse(error);
  },

  async signIn({ email, password }) {
    const supabase = await supabaseForRequest();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) refuse(error);
    const { data: level } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    return {
      userId: data.user.id,
      needsSecondFactor: level?.nextLevel === "aal2" && level.currentLevel !== "aal2",
    };
  },

  async passSecondFactor(code) {
    const { supabase, factor } = await verifiedFactor();
    if (!factor) throw new DomainError("code_invalid");
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    if (error) refuse(error);
  },

  async signOut() {
    const supabase = await supabaseForRequest();
    await supabase.auth.signOut({ scope: "local" });
  },

  async signOutEverywhereElse() {
    const supabase = await supabaseForRequest();
    const { error } = await supabase.auth.signOut({ scope: "others" });
    if (error) refuse(error);
  },

  async requestReset({ email }) {
    const supabase = await supabaseForRequest();
    const { error } = await supabase.auth.resetPasswordForEmail(email);
    if (error?.code === "over_email_send_rate_limit") refuse(error);
  },

  async reset({ email, code, password }) {
    const supabase = await supabaseForRequest();
    const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: "recovery" });
    if (error) refuse(error);
    if (!data.user) throw new DomainError("code_invalid");
    const { error: failed } = await supabase.auth.updateUser({ password });
    // Whatever happens, the recovery session ends here and the person signs in properly.
    await supabase.auth.signOut({ scope: "global" });
    if (failed) refuse(failed);
    return { userId: data.user.id };
  },

  async checkPassword(password) {
    const session = await supabaseAuth.session();
    if (!session) throw new DomainError("signed_out");
    const probe = supabaseThrowaway();
    const { data, error } = await probe.auth.signInWithPassword({ email: session.email, password });
    if (data.session) await probe.auth.signOut({ scope: "local" });
    return !error;
  },

  async changePassword(password) {
    const supabase = await supabaseForRequest();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) refuse(error);
    await supabase.auth.signOut({ scope: "others" });
  },

  async requestEmailChange({ email }) {
    const supabase = await supabaseForRequest();
    const { error } = await supabase.auth.updateUser({ email });
    if (error && error.code !== "email_exists") refuse(error);
  },

  async confirmEmailChange({ email, code }) {
    const supabase = await supabaseForRequest();
    const { error } = await supabase.auth.verifyOtp({ email, token: code, type: "email_change" });
    if (error) refuse(error);
  },

  async startSecondFactor() {
    const { supabase, all } = await verifiedFactor();
    for (const factor of all) {
      if (factor.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: factor.id });
    }
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", issuer: "Escarla" });
    if (error) refuse(error);
    return { uri: data.totp.uri, secret: data.totp.secret };
  },

  async confirmSecondFactor(code) {
    const { supabase, all } = await verifiedFactor();
    const pending = all.find((factor) => factor.factor_type === "totp" && factor.status === "unverified");
    if (!pending) throw new DomainError("code_expired");
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: pending.id, code });
    if (error) refuse(error);
  },

  async removeSecondFactor(userId) {
    const admin = supabaseAdmin();
    const { data, error } = await admin.auth.admin.mfa.listFactors({ userId });
    if (error) refuse(error);
    for (const factor of data.factors) await admin.auth.admin.mfa.deleteFactor({ id: factor.id, userId });
  },

  async endAllSessions(userId) {
    await asSystem((tx) => call(tx, sql`app.end_all_sessions(${userId}::uuid)`));
  },
};
