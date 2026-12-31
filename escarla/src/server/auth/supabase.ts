import "server-only";
import type { AuthError, GenerateLinkParams } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { Locale } from "@/i18n/config";
import { keyedHash, randomDigits, randomToken, safeEqual, sign, verifySigned } from "@/server/crypto";
import { asSystem, call, rowsOf, sql } from "@/server/db";
import { queueEmail } from "@/server/email";
import { DomainError } from "@/server/errors";
import { pendingCookie } from "./cookie-names";
import { cookieOptions, forgetSession, rememberedSession, rememberSession } from "./session-cookie";
import { supabaseAdmin, supabaseForRequest, supabaseThrowaway } from "./supabase-client";
import type { AuthProvider, Session } from "./types";

/**
 * The live sign-in service. Supabase keeps the passwords, second factors and sessions. Everything
 * it would otherwise say to a member goes through our own outbox instead, in their language: it
 * hands us each code and sends no email of its own.
 */

const codeMinutes = 15;

/** Maps the service's error codes to ours, and never repeats its wording to the visitor. */
function refuse(error: AuthError): never {
  switch (error.code) {
    case "invalid_credentials":
      throw new DomainError("invalid_credentials");
    case "email_not_confirmed":
      throw new DomainError("email_unconfirmed");
    case "otp_expired":
      // The service answers a wrong code and an old one alike.
      throw new DomainError("code_unusable");
    case "mfa_verification_failed":
    case "mfa_verification_rejected":
      throw new DomainError("code_invalid");
    case "weak_password":
      throw new DomainError("password_common");
    case "same_password":
      throw new DomainError("password_reused");
    case "current_password_required":
    case "current_password_invalid":
      throw new DomainError("password_wrong");
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      throw new DomainError("too_many_attempts", "60");
    case "insufficient_aal":
    case "session_not_found":
    case "refresh_token_not_found":
      throw new DomainError("signed_out");
    default:
      console.error("[auth]", error.status, error.code, error.message);
      throw new DomainError("unexpected");
  }
}

/** Who an address belongs to, if anybody. The answer is private in itself, so it stays on the server. */
const lookUp = (email: string) =>
  asSystem(async (tx) => (await rowsOf<{ id: string; confirmed: boolean }>(tx, sql`app.sign_in_for(${email})`))[0] ?? null);

/** Takes as long for an address with an account as for one without, so the wait gives nothing away. */
async function evenly(work: () => Promise<void>): Promise<void> {
  const pace = new Promise((done) => setTimeout(done, 900));
  try {
    await work();
  } finally {
    await pace;
  }
}

async function sendCode(template: "confirm_email" | "reset_password", request: GenerateLinkParams, locale: Locale) {
  const { data, error } = await supabaseAdmin().auth.admin.generateLink(request);
  if (error) refuse(error);
  const { user, properties } = data;
  await asSystem((tx) =>
    queueEmail(tx, { template, userId: user.id, to: request.email, locale, code: properties.email_otp }),
  );
}

async function requireSession(): Promise<Session> {
  const session = await supabaseAuth.session();
  if (!session) throw new DomainError("signed_out");
  return session;
}

/** Ties a session the service has just opened to this browser. */
async function openedHere(token: string): Promise<void> {
  const claims = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")) as { sub: string; session_id: string };
  await rememberSession({ sessionId: claims.session_id, userId: claims.sub });
}

/**
 * The factor this member turned on here, after giving their password. The service would let anybody
 * holding their token add or remove one, so what it lists is not taken as their wish.
 */
const ownFactor = (userId: string) =>
  asSystem(async (tx) => (await tx.selectFrom("accounts").select("second_factor_id").where("id", "=", userId).executeTakeFirst())?.second_factor_id ?? null);

const keepFactor = (userId: string, factor: string | null) =>
  asSystem((tx) => tx.updateTable("accounts").set({ second_factor_id: factor }).where("id", "=", userId).execute());

/** The service writes each step of a sign-in into the token, with the second it was taken. */
function lastCode(steps: unknown): Date | null {
  const times = (Array.isArray(steps) ? steps : []).map((step: { method?: string; timestamp?: number }) => (step.method === "totp" ? Number(step.timestamp) : 0));
  const latest = Math.max(0, ...times);
  return latest > 0 ? new Date(latest * 1000) : null;
}

type PendingAddress = { user: string; email: string; hash: string; until: number };
const addressHash = (user: string, email: string, code: string) => keyedHash(`${user}:${email}:${code}`, "email-code");

export const supabaseAuth: AuthProvider = {
  async session() {
    const opened = await rememberedSession();
    if (!opened) return null;
    const supabase = await supabaseForRequest();
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (!claims?.sub || typeof claims.session_id !== "string") return null;
    const { sub: userId, session_id: sessionId } = claims;
    if (opened.userId !== userId || opened.sessionId !== sessionId) return null;
    // A valid token is not enough: the session behind it may have been ended from another device,
    // and the address in it may have changed since it was issued.
    const state = await asSystem(async (tx) => {
      const { rows } = await sql<{ live: boolean; factor: boolean; email: string | null }>`
        select app.session_is_live(${userId}::uuid, ${sessionId}::uuid) as live,
          app.has_second_factor(${userId}::uuid) as factor,
          app.account_email(${userId}::uuid) as email`.execute(tx);
      return rows[0];
    });
    if (!state?.live || !state.email) return null;
    return {
      userId,
      sessionId,
      email: state.email,
      aal: claims.aal === "aal2" ? "aal2" : "aal1",
      hasSecondFactor: state.factor,
      secondStepAt: lastCode(claims.amr),
    };
  },

  async signUp({ email, password, locale }) {
    await evenly(async () => {
      const known = await lookUp(email);
      if (known?.confirmed) {
        // Same screen, same wait; only the inbox knows the difference.
        await asSystem((tx) => queueEmail(tx, { template: "already_registered", userId: known.id, to: email, locale }));
        return;
      }
      await sendCode("confirm_email", { type: "signup", email, password }, locale);
    });
  },

  async confirmSignUp({ email, code, password }) {
    // For as long as it lasts, a session opened by an emailed code may change the password without
    // giving the old one. So the code is used up here, and the browser gets a session of its own.
    const once = await supabaseThrowaway();
    const { data, error } = await once.auth.verifyOtp({ email, token: code, type: "signup" });
    if (error) refuse(error);
    if (!data.user) throw new DomainError("code_unusable");
    // Somebody else may have registered this address first, hoping its owner would confirm it. The
    // password that counts is the one typed by whoever can read the email.
    const { error: failed } = await once.auth.updateUser({ password });
    if (failed && failed.code !== "same_password") {
      // Nobody has an account yet. Without this it would be left open to whoever came first.
      await supabaseAdmin().auth.admin.deleteUser(data.user.id);
      refuse(failed);
    }
    await supabaseAuth.signIn({ email, password });
    await once.auth.signOut({ scope: "local" });
    return { userId: data.user.id };
  },

  async resendSignUpCode({ email, locale }) {
    const known = await lookUp(email);
    // Only for a registration already under way: this is not another way to start one.
    if (!known || known.confirmed) return;
    await sendCode("confirm_email", { type: "signup", email, password: randomToken() }, locale);
  },

  async signIn({ email, password }) {
    const supabase = await supabaseForRequest();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) refuse(error);
    const userId = data.user.id;
    await openedHere(data.session.access_token);
    const own = await ownFactor(userId);
    if (!own && data.user.factors?.some((factor) => factor.status === "verified")) {
      // Left there, it would keep them from changing their own password.
      console.error("[auth] removed a second factor that was not turned on here");
      await supabaseAuth.removeSecondFactor(userId);
    }
    return { userId, needsSecondFactor: own !== null };
  },

  async passSecondFactor(code) {
    const { userId } = await requireSession();
    const factorId = await ownFactor(userId);
    if (!factorId) throw new DomainError("code_invalid");
    const supabase = await supabaseForRequest();
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
    // Taken away with a stolen token. A recovery code still gets its owner in.
    if (error?.code === "mfa_factor_not_found") throw new DomainError("code_invalid");
    if (error) refuse(error);
  },

  async signOut() {
    const supabase = await supabaseForRequest();
    await supabase.auth.signOut({ scope: "local" });
    await forgetSession();
  },

  async signOutEverywhereElse() {
    const supabase = await supabaseForRequest();
    const { error } = await supabase.auth.signOut({ scope: "others" });
    if (error) refuse(error);
  },

  async requestReset({ email, locale }) {
    await evenly(async () => {
      const known = await lookUp(email);
      if (known?.confirmed) await sendCode("reset_password", { type: "recovery", email }, locale);
    });
  },

  async reset({ email, code, password }) {
    const once = await supabaseThrowaway();
    const { data, error } = await once.auth.verifyOtp({ email, token: code, type: "recovery" });
    if (error) refuse(error);
    if (!data.user) throw new DomainError("code_unusable");
    // The service wants the second step before it lets a member change their password, and somebody
    // who has forgotten it cannot get that far. The emailed code is enough for this; signing in
    // afterwards still takes both.
    const { error: failed } = await supabaseAdmin().auth.admin.updateUserById(data.user.id, { password });
    // Whatever happens, every session ends here and the person signs in properly.
    await once.auth.signOut({ scope: "global" });
    if (failed) refuse(failed);
    return { userId: data.user.id };
  },

  async checkPassword(password) {
    const session = await requireSession();
    const probe = await supabaseThrowaway();
    const { data, error } = await probe.auth.signInWithPassword({ email: session.email, password });
    if (data.session) await probe.auth.signOut({ scope: "local" });
    if (error && error.code !== "invalid_credentials") refuse(error);
    return !error;
  },

  async changePassword({ current, password }) {
    const supabase = await supabaseForRequest();
    const { error } = await supabase.auth.updateUser({ password, current_password: current });
    if (error) refuse(error);
    await supabase.auth.signOut({ scope: "others" });
  },

  /**
   * The service's own way of changing an address asks both mailboxes, which strands anybody who has
   * lost the old one. It stays switched on, for whoever goes round this server with a stolen token.
   * Here the password has just been given, and the old address is told.
   */
  async requestEmailChange({ email, locale }) {
    const { userId } = await requireSession();
    if ((await lookUp(email))?.confirmed) return;
    const code = randomDigits(6);
    const pending: PendingAddress = {
      user: userId, email, hash: addressHash(userId, email, code), until: Date.now() + codeMinutes * 60_000,
    };
    (await cookies()).set(pendingCookie, sign(Buffer.from(JSON.stringify(pending)).toString("base64url"), "email-change"), {
      ...cookieOptions(), maxAge: codeMinutes * 60,
    });
    await asSystem((tx) => queueEmail(tx, { template: "change_email", userId, to: email, locale, code }));
  },

  async confirmEmailChange({ email, code }) {
    const { userId } = await requireSession();
    const jar = await cookies();
    const payload = verifySigned(jar.get(pendingCookie)?.value, "email-change");
    const pending = payload ? (JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as PendingAddress) : null;
    if (!pending || pending.user !== userId || pending.until < Date.now()) throw new DomainError("code_expired");
    if (pending.email !== email || !safeEqual(pending.hash, addressHash(userId, email, code))) throw new DomainError("code_invalid");
    const admin = supabaseAdmin().auth.admin;
    // A registration nobody ever confirmed does not keep an address from the person who can read its mail.
    const known = await lookUp(email);
    if (known && !known.confirmed) await admin.deleteUser(known.id);
    const { error } = await admin.updateUserById(userId, { email, email_confirm: true });
    if (error) refuse(error);
    jar.delete(pendingCookie);
  },

  async startSecondFactor() {
    const supabase = await supabaseForRequest();
    const { data: factors, error: unread } = await supabase.auth.mfa.listFactors();
    if (unread) refuse(unread);
    for (const factor of factors.all) {
      if (factor.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: factor.id });
    }
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", issuer: "Escarla" });
    if (error) refuse(error);
    return { uri: data.totp.uri, secret: data.totp.secret };
  },

  async confirmSecondFactor(code) {
    const { userId } = await requireSession();
    const supabase = await supabaseForRequest();
    const { data: factors, error: unread } = await supabase.auth.mfa.listFactors();
    if (unread) refuse(unread);
    const pending = factors.all.find((factor) => factor.factor_type === "totp" && factor.status === "unverified");
    if (!pending) throw new DomainError("code_expired");
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: pending.id, code });
    if (error) refuse(error);
    await keepFactor(userId, pending.id);
  },

  async removeSecondFactor(userId) {
    await keepFactor(userId, null);
    const admin = supabaseAdmin();
    const { data, error } = await admin.auth.admin.mfa.listFactors({ userId });
    if (error) refuse(error);
    for (const factor of data.factors) await admin.auth.admin.mfa.deleteFactor({ id: factor.id, userId });
  },

  async endAllSessions(userId) {
    await asSystem((tx) => call(tx, sql`app.end_all_sessions(${userId}::uuid)`));
  },
};
