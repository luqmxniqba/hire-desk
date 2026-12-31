"use server";

import { getLocale } from "next-intl/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { localeIn, withLocale } from "@/i18n/paths";
import { safeNext } from "@/lib/safe-next";
import { clientAddress, isDeniedEmail, openAccount, recordActivity } from "@/server/account";
import { publicAction } from "@/server/action";
import { auth, currentSession } from "@/server/auth";
import { pendingCookie } from "@/server/auth/cookie-names";
import { isCommonPassword } from "@/server/auth/password";
import { keyedHash, verifySigned } from "@/server/crypto";
import { asSystem, sql } from "@/server/db";
import { queueEmail } from "@/server/email";
import { renderEmail, type EmailData, type EmailTemplate } from "@/server/email/templates";
import { isDemo } from "@/server/env";
import { DomainError } from "@/server/errors";
import { enforceLimit } from "@/server/rate-limit";
import { currentPassword, email, newPassword, sixDigits } from "./schema";

/**
 * Registration, sign-in and recovery. None of these reveals whether an address has an account:
 * the answer to "is this person a member?" is itself private here.
 */

export const join = publicAction(
  { input: z.object({ email, password: newPassword }), limit: "sign-up:address" },
  async (input) => {
    if (isCommonPassword(input.password, input.email)) throw new DomainError("password_common");
    await enforceLimit("code:send", input.email);
    // Someone who was removed gets the same screen as everybody else, and no code.
    if (!(await isDeniedEmail(input.email))) {
      await (await auth()).signUp({ ...input, locale: await getLocale() });
    }
    return { email: input.email };
  },
);

export const confirmJoin = publicAction({ input: z.object({ email, code: sixDigits, password: newPassword }) }, async (input) => {
  if (isCommonPassword(input.password, input.email)) throw new DomainError("password_common");
  await enforceLimit("code:check", input.email);
  const { userId } = await (await auth()).confirmSignUp(input);
  await openAccount(userId, await getLocale());
  return redirect({ href: "/welcome/about", locale: await getLocale() });
});

export const resendCode = publicAction({ input: z.object({ email }) }, async (input) => {
  await enforceLimit("code:send", input.email);
  await (await auth()).resendSignUpCode({ email: input.email, locale: await getLocale() });
  return null;
});

export const signIn = publicAction(
  {
    input: z.object({ email, password: currentPassword, next: z.string().optional() }),
    limit: "sign-in:address",
  },
  async (input) => {
    await enforceLimit("sign-in:person", `${input.email} ${await clientAddress()}`);
    await enforceLimit("sign-in:email", input.email);
    const locale = await getLocale();
    const { userId, needsSecondFactor } = await (await auth()).signIn(input);
    const next = safeNext(input.next);
    if (needsSecondFactor) return redirect({ href: `/sign-in/two-step?next=${encodeURIComponent(next)}`, locale });
    await openAccount(userId, locale);
    await recordActivity(userId, "signed_in");
    return arrive(next);
  },
);

export const passTwoStep = publicAction(
  { input: z.object({ code: sixDigits, next: z.string().optional() }) },
  async (input) => {
    const session = await currentSession();
    if (!session) throw new DomainError("signed_out");
    await enforceLimit("code:check", session.userId);
    await (await auth()).passSecondFactor(input.code);
    await openAccount(session.userId, await getLocale());
    // Staff give another code during a session that is already open.
    if (session.aal !== "aal2") await recordActivity(session.userId, "signed_in");
    return arrive(safeNext(input.next));
  },
);

/** A recovery code gets someone in once and turns two-step sign-in off, because their app is gone. */
export const useRecoveryCode = publicAction(
  { input: z.object({ recovery: z.string({ error: "required" }).trim().min(8, "required").max(40, "too_long"), next: z.string().optional() }) },
  async (input) => {
    const session = await currentSession();
    if (!session) throw new DomainError("signed_out");
    await enforceLimit("code:check", session.userId);
    const code = input.recovery.toLowerCase().replace(/[^a-z0-9]/g, "");
    const used = await asSystem(async (tx) => {
      const row = await tx
        .updateTable("recovery_codes")
        .set({ used_at: new Date() })
        .where("user_id", "=", session.userId)
        .where("code_hash", "=", keyedHash(`${session.userId}:${code}`, "recovery-code"))
        .where("used_at", "is", null)
        .returning("code_hash")
        .executeTakeFirst();
      if (!row) return false;
      await tx.deleteFrom("recovery_codes").where("user_id", "=", session.userId).execute();
      await queueEmail(tx, {
        template: "security_change",
        userId: session.userId,
        locale: await getLocale(),
        data: { variant: "two_step_off", path: "/settings/security" },
      });
      return true;
    });
    if (!used) throw new DomainError("code_invalid");
    await (await auth()).removeSecondFactor(session.userId);
    await openAccount(session.userId, await getLocale());
    await recordActivity(session.userId, "recovery_code_used");
    return arrive(safeNext(input.next));
  },
);

export const requestReset = publicAction({ input: z.object({ email }), limit: "sign-up:address" }, async (input) => {
  await enforceLimit("code:send", input.email);
  await (await auth()).requestReset({ email: input.email, locale: await getLocale() });
  return { email: input.email };
});

export const resetPassword = publicAction(
  { input: z.object({ email, code: sixDigits, password: newPassword }) },
  async (input) => {
    if (isCommonPassword(input.password, input.email)) throw new DomainError("password_common");
    await enforceLimit("code:check", input.email);
    const { userId } = await (await auth()).reset(input);
    await recordActivity(userId, "password_reset");
    await asSystem(async (tx) =>
      queueEmail(tx, { template: "security_change", userId, locale: await getLocale(), data: { variant: "password", path: "/settings/security" } }),
    );
    return null;
  },
);

export const signOut = publicAction({ input: z.object({}) }, async () => {
  await (await auth()).signOut();
  return redirect({ href: "/", locale: await getLocale() });
});

/** The locale is already part of a path we recorded, so this redirect must not add it again. */
async function arrive(path: string): Promise<never> {
  const { redirect: go } = await import("next/navigation");
  const settled = localeIn(path) !== null || /^\/(admin|demo)(\/|$)/.test(path);
  return go(settled ? path : withLocale(path, await getLocale()));
}

/**
 * Demonstration only: the email this browser just asked for, shown on the page because nothing is
 * really sent. The signed cookie ties it to this browser, so nobody can read another person's code.
 */
export const demonstrationEmail = publicAction({ input: z.object({}) }, async () => {
  if (!isDemo()) return null;
  const codeId = verifySigned((await cookies()).get(pendingCookie)?.value, "pending-code");
  if (!codeId) return null;
  const row = await asSystem((tx) =>
    tx
      .selectFrom("auth_local.email_codes as c")
      .innerJoin("auth.users as u", "u.id", "c.user_id")
      // By address, because somebody who is still registering has no account for the email to belong to.
      .innerJoin("email_outbox as e", (join) => join.on(sql<boolean>`e.payload ->> 'to' = coalesce(c.new_email, u.email)`))
      .select(["e.template", "e.payload"])
      .where("c.id", "=", codeId)
      .where("e.template", "in", ["confirm_email", "reset_password", "change_email"])
      .orderBy("e.created_at", "desc")
      .limit(1)
      .executeTakeFirst(),
  );
  if (!row) return null;
  const data = row.payload as EmailData;
  const { subject } = await renderEmail(row.template as EmailTemplate, await getLocale(), data);
  return { subject, code: data.code ?? "" };
});
