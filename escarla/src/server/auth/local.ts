import "server-only";
import { cookies, headers } from "next/headers";
import { asSystem, sql, type Tx } from "@/server/db";
import { keyedHash, randomDigits, safeEqual, seal, sign, unseal, verifySigned } from "@/server/crypto";
import { queueEmail } from "@/server/email";
import { isDemo } from "@/server/env";
import { DomainError } from "@/server/errors";
import { hashPassword, verifyPassword, wasteTime } from "./password";
import { pendingCookie, sessionDays } from "./cookie-names";
import { cookieOptions, forgetSession, rememberedSession, rememberSession } from "./session-cookie";
import { currentStep, matchTotp, newTotpSecret, totpUri } from "./totp";
import type { AuthProvider, Session } from "./types";

/**
 * The stand-in used by the demonstration and the test suite when Supabase Auth is not configured.
 * It is a complete implementation (scrypt, single-use expiring codes, lockout, two-step sign-in,
 * revocable sessions) but it is not the live path: see docs/DEPLOYMENT.md.
 */

const codeMinutes = 15;

type Purpose = "signup" | "recovery" | "email_change";

async function openSession(userId: string, aal: "aal1" | "aal2"): Promise<void> {
  const agent = (await headers()).get("user-agent")?.slice(0, 300) ?? null;
  const sessionId = await asSystem(async (tx) => {
    await tx.updateTable("auth.users").set({ last_sign_in_at: new Date() }).where("id", "=", userId).execute();
    const row = await tx
      .insertInto("auth_local.sessions")
      .values({ user_id: userId, aal, user_agent: agent, expires_at: new Date(Date.now() + sessionDays * 864e5) })
      .returning("id")
      .executeTakeFirstOrThrow();
    return row.id;
  });
  await rememberSession({ sessionId, userId });
}

/** Ties a code to the browser that asked for it, so a code triggered by someone else is useless. */
async function rememberCode(codeId: string) {
  (await cookies()).set(pendingCookie, sign(codeId, "pending-code"), {
    ...cookieOptions(),
    maxAge: codeMinutes * 60,
  });
}

async function issueCode(tx: Tx, userId: string, purpose: Purpose, newEmail?: string) {
  const code = randomDigits(6);
  await tx
    .updateTable("auth_local.email_codes")
    .set({ used_at: new Date() })
    .where("user_id", "=", userId)
    .where("purpose", "=", purpose)
    .where("used_at", "is", null)
    .execute();
  const { id } = await tx
    .insertInto("auth_local.email_codes")
    .values({
      user_id: userId,
      purpose,
      code_hash: keyedHash(`${userId}:${code}`, "email-code"),
      new_email: newEmail ?? null,
      expires_at: new Date(Date.now() + codeMinutes * 60_000),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return { id, code };
}

async function redeemCode(purpose: Purpose, email: string, code: string) {
  const codeId = verifySigned((await cookies()).get(pendingCookie)?.value, "pending-code");
  if (!codeId) throw new DomainError("code_expired");
  const result = await asSystem(async (tx) => {
    const row = await tx
      .selectFrom("auth_local.email_codes as c")
      .innerJoin("auth.users as u", "u.id", "c.user_id")
      .select(["c.id", "c.user_id", "c.code_hash", "c.attempts", "c.expires_at", "c.used_at", "c.new_email", "u.email"])
      .where("c.id", "=", codeId)
      .where("c.purpose", "=", purpose)
      .forUpdate("c")
      .executeTakeFirst();
    const address = purpose === "email_change" ? row?.new_email : row?.email;
    if (!row || row.used_at || row.expires_at < new Date() || row.attempts >= 6) return "expired" as const;
    if (address !== email || !safeEqual(row.code_hash, keyedHash(`${row.user_id}:${code}`, "email-code"))) {
      await tx
        .updateTable("auth_local.email_codes")
        .set({ attempts: row.attempts + 1 })
        .where("id", "=", row.id)
        .execute();
      return "invalid" as const;
    }
    await tx.updateTable("auth_local.email_codes").set({ used_at: new Date() }).where("id", "=", row.id).execute();
    return { userId: row.user_id };
  });
  if (result === "expired") throw new DomainError("code_expired");
  if (result === "invalid") throw new DomainError("code_invalid");
  (await cookies()).delete(pendingCookie);
  return result;
}

const findUser = (tx: Tx, email: string) =>
  tx
    .selectFrom("auth.users as u")
    .leftJoin("auth_local.credentials as c", "c.user_id", "u.id")
    .leftJoin("auth_local.totp_factors as t", (join) =>
      join.onRef("t.user_id", "=", "u.id").on("t.confirmed_at", "is not", null),
    )
    .select([
      "u.id",
      "u.email",
      "u.email_confirmed_at",
      "c.password_hash",
      "c.failed_attempts",
      "c.locked_until",
      "t.user_id as factor",
    ])
    .where("u.email", "=", email)
    .executeTakeFirst();

async function requireSession(): Promise<Session> {
  const session = await localAuth.session();
  if (!session) throw new DomainError("signed_out");
  return session;
}

export const localAuth: AuthProvider = {
  async session() {
    const cookie = await rememberedSession();
    if (!cookie) return null;
    const row = await asSystem(async (tx) => {
      const found = await tx
        .selectFrom("auth_local.sessions as s")
        .innerJoin("auth.users as u", "u.id", "s.user_id")
        .leftJoin("auth_local.totp_factors as t", (join) =>
          join.onRef("t.user_id", "=", "u.id").on("t.confirmed_at", "is not", null),
        )
        .select(["s.id", "s.user_id", "s.aal", "s.last_seen_at", "u.email", "t.user_id as factor"])
        .where("s.id", "=", cookie.sessionId)
        .where("s.user_id", "=", cookie.userId)
        .where("s.expires_at", ">", new Date())
        .executeTakeFirst();
      if (found && found.last_seen_at.getTime() < Date.now() - 5 * 60_000) {
        await tx
          .updateTable("auth_local.sessions")
          .set({ last_seen_at: new Date() })
          .where("id", "=", found.id)
          .execute();
      }
      return found;
    });
    if (!row?.email) return null;
    return {
      userId: row.user_id,
      sessionId: row.id,
      email: row.email,
      aal: row.aal === "aal2" ? "aal2" : "aal1",
      hasSecondFactor: Boolean(row.factor),
      // Only staff are asked again after a while, and the demonstration never asks them.
      secondStepAt: null,
    };
  },

  async signUp({ email, password, locale }) {
    const hash = await hashPassword(password);
    const codeId = await asSystem(async (tx) => {
      const existing = await findUser(tx, email);
      if (existing?.email_confirmed_at) {
        // Same screen, same timing; only the inbox knows the difference.
        await queueEmail(tx, { template: "already_registered", userId: existing.id, to: email, locale });
        return null;
      }
      const userId =
        existing?.id ??
        (await tx.insertInto("auth.users").values({ email }).returning("id").executeTakeFirstOrThrow()).id;
      await tx
        .insertInto("auth_local.credentials")
        .values({ user_id: userId, password_hash: hash })
        .onConflict((c) => c.column("user_id").doUpdateSet({ password_hash: hash, updated_at: new Date() }))
        .execute();
      const { id, code } = await issueCode(tx, userId, "signup");
      await queueEmail(tx, { template: "confirm_email", userId, to: email, locale, code });
      return id;
    });
    if (codeId) await rememberCode(codeId);
  },

  async confirmSignUp({ email, code, password }) {
    const { userId } = await redeemCode("signup", email, code);
    const hash = await hashPassword(password);
    await asSystem(async (tx) => {
      await tx.updateTable("auth.users").set({ email_confirmed_at: new Date() }).where("id", "=", userId).execute();
      // Whoever can read the email decides, not whoever registered the address first.
      await tx.updateTable("auth_local.credentials").set({ password_hash: hash, updated_at: new Date() }).where("user_id", "=", userId).execute();
    });
    await openSession(userId, "aal1");
    return { userId };
  },

  async resendSignUpCode({ email, locale }) {
    const codeId = await asSystem(async (tx) => {
      const user = await findUser(tx, email);
      if (!user || user.email_confirmed_at) return null;
      const { id, code } = await issueCode(tx, user.id, "signup");
      await queueEmail(tx, { template: "confirm_email", userId: user.id, to: email, locale, code });
      return id;
    });
    if (codeId) await rememberCode(codeId);
  },

  async signIn({ email, password }) {
    const user = await asSystem((tx) => findUser(tx, email));
    if (!user?.password_hash) {
      await wasteTime(password);
      throw new DomainError("invalid_credentials");
    }
    if (user.locked_until && user.locked_until > new Date()) {
      throw new DomainError("too_many_attempts", String(Math.ceil((user.locked_until.getTime() - Date.now()) / 1000)));
    }
    const correct = await verifyPassword(password, user.password_hash);
    await asSystem((tx) =>
      tx
        .updateTable("auth_local.credentials")
        .set(
          correct
            ? { failed_attempts: 0, locked_until: null }
            : {
                failed_attempts: sql<number>`failed_attempts + 1`,
                locked_until: sql<Date | null>`case when failed_attempts >= 7 then now() + interval '15 minutes' end`,
              },
        )
        .where("user_id", "=", user.id)
        .execute(),
    );
    if (!correct) throw new DomainError("invalid_credentials");
    if (!user.email_confirmed_at) throw new DomainError("email_unconfirmed");
    await openSession(user.id, "aal1");
    return { userId: user.id, needsSecondFactor: Boolean(user.factor) };
  },

  async passSecondFactor(code) {
    const session = await requireSession();
    const step = await asSystem(async (tx) => {
      const factor = await tx
        .selectFrom("auth_local.totp_factors")
        .selectAll()
        .where("user_id", "=", session.userId)
        .where("confirmed_at", "is not", null)
        .forUpdate()
        .executeTakeFirst();
      if (!factor) return null;
      const matched = matchTotp(unseal(factor.secret_cipher, "totp", session.userId), code, factor.last_used_step);
      if (matched !== null) {
        await tx
          .updateTable("auth_local.totp_factors")
          .set({ last_used_step: matched })
          .where("user_id", "=", session.userId)
          .execute();
        await tx
          .updateTable("auth_local.sessions")
          .set({ aal: "aal2" })
          .where("id", "=", session.sessionId)
          .execute();
      }
      return matched;
    });
    if (step === null) throw new DomainError("code_invalid");
  },

  async signOut() {
    const cookie = await rememberedSession();
    if (cookie) {
      await asSystem((tx) => tx.deleteFrom("auth_local.sessions").where("id", "=", cookie.sessionId).execute());
    }
    await forgetSession();
  },

  async signOutEverywhereElse() {
    const session = await requireSession();
    await asSystem((tx) =>
      tx
        .deleteFrom("auth_local.sessions")
        .where("user_id", "=", session.userId)
        .where("id", "!=", session.sessionId)
        .execute(),
    );
  },

  async requestReset({ email, locale }) {
    const codeId = await asSystem(async (tx) => {
      const user = await findUser(tx, email);
      if (!user?.email_confirmed_at) return null;
      const { id, code } = await issueCode(tx, user.id, "recovery");
      await queueEmail(tx, { template: "reset_password", userId: user.id, to: email, locale, code });
      return id;
    });
    if (codeId) await rememberCode(codeId);
  },

  async reset({ email, code, password }) {
    const { userId } = await redeemCode("recovery", email, code);
    const hash = await hashPassword(password);
    await asSystem(async (tx) => {
      await tx
        .updateTable("auth_local.credentials")
        .set({ password_hash: hash, failed_attempts: 0, locked_until: null, updated_at: new Date() })
        .where("user_id", "=", userId)
        .execute();
      await tx.deleteFrom("auth_local.sessions").where("user_id", "=", userId).execute();
    });
    return { userId };
  },

  async checkPassword(password) {
    const session = await requireSession();
    const row = await asSystem((tx) =>
      tx
        .selectFrom("auth_local.credentials")
        .select("password_hash")
        .where("user_id", "=", session.userId)
        .executeTakeFirst(),
    );
    return row ? verifyPassword(password, row.password_hash) : false;
  },

  async changePassword({ password }) {
    const session = await requireSession();
    const hash = await hashPassword(password);
    await asSystem(async (tx) => {
      await tx
        .updateTable("auth_local.credentials")
        .set({ password_hash: hash, updated_at: new Date() })
        .where("user_id", "=", session.userId)
        .execute();
      await tx
        .deleteFrom("auth_local.sessions")
        .where("user_id", "=", session.userId)
        .where("id", "!=", session.sessionId)
        .execute();
    });
  },

  async requestEmailChange({ email, locale }) {
    const session = await requireSession();
    const codeId = await asSystem(async (tx) => {
      if ((await findUser(tx, email))?.email_confirmed_at) return null;
      const { id, code } = await issueCode(tx, session.userId, "email_change", email);
      await queueEmail(tx, { template: "change_email", userId: session.userId, to: email, locale, code });
      return id;
    });
    if (codeId) await rememberCode(codeId);
  },

  async confirmEmailChange({ email, code }) {
    const { userId } = await redeemCode("email_change", email, code);
    await asSystem(async (tx) => {
      // A registration nobody ever confirmed does not keep an address from the person who can read its mail.
      await tx.deleteFrom("auth.users").where("email", "=", email).where("email_confirmed_at", "is", null).execute();
      await tx.updateTable("auth.users").set({ email }).where("id", "=", userId).execute();
    });
  },

  async startSecondFactor() {
    const session = await requireSession();
    const secret = newTotpSecret();
    await asSystem(async (tx) => {
      await tx
        .deleteFrom("auth_local.totp_factors")
        .where("user_id", "=", session.userId)
        .where("confirmed_at", "is", null)
        .execute();
      await tx
        .insertInto("auth_local.totp_factors")
        .values({ user_id: session.userId, secret_cipher: seal(secret, "totp", session.userId) })
        .execute();
    });
    return { secret, uri: totpUri(secret, session.email) };
  },

  async confirmSecondFactor(code) {
    const session = await requireSession();
    const matched = await asSystem(async (tx) => {
      const factor = await tx
        .selectFrom("auth_local.totp_factors")
        .selectAll()
        .where("user_id", "=", session.userId)
        .where("confirmed_at", "is", null)
        .executeTakeFirst();
      if (!factor) return false;
      const step = matchTotp(unseal(factor.secret_cipher, "totp", session.userId), code, currentStep() - 3);
      if (step === null) return false;
      await tx
        .updateTable("auth_local.totp_factors")
        .set({ confirmed_at: new Date(), last_used_step: step })
        .where("user_id", "=", session.userId)
        .execute();
      await tx.updateTable("auth_local.sessions").set({ aal: "aal2" }).where("id", "=", session.sessionId).execute();
      return true;
    });
    if (!matched) throw new DomainError("code_invalid");
  },

  async removeSecondFactor(userId) {
    await asSystem((tx) => tx.deleteFrom("auth_local.totp_factors").where("user_id", "=", userId).execute());
  },

  async endAllSessions(userId) {
    await asSystem((tx) => tx.deleteFrom("auth_local.sessions").where("user_id", "=", userId).execute());
  },
};

/** Demonstration only: opens a session as one of the fictional people without a password. */
export async function openDemonstrationSession(userId: string): Promise<void> {
  if (!isDemo()) throw new Error("Demonstration sessions exist only in demonstration mode");
  const allowed = await asSystem((tx) =>
    tx.selectFrom("accounts").select("id").where("id", "=", userId).where("is_demo", "=", true).executeTakeFirst(),
  );
  if (!allowed) throw new DomainError("not_found");
  await openSession(userId, "aal1");
}

