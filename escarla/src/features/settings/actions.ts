"use server";

import { getLocale } from "next-intl/server";
import { cookies } from "next/headers";
import { renderSVG } from "uqr";
import { z } from "zod";
import { currentPassword, email, newPassword, sixDigits } from "@/features/auth/schema";
import { recordConsent } from "@/features/profile/save";
import { currencies, locales } from "@/i18n/config";
import { regionalFormat } from "@/i18n/format";
import { getPathname, redirect } from "@/i18n/navigation";
import { localeCookie } from "@/i18n/routing";
import { locationPrecisions, messageRetention } from "@/lib/vocabulary";
import { recordActivity } from "@/server/account";
import { memberAction } from "@/server/action";
import { auth } from "@/server/auth";
import { isCommonPassword } from "@/server/auth/password";
import { catalogue, soldIn } from "@/server/billing/catalogue";
import { cancelMembership } from "@/server/billing/service";
import { keyedHash, randomToken } from "@/server/crypto";
import { asMember, asSystem, call, sql } from "@/server/db";
import { queueEmail } from "@/server/email";
import type { AccountStatus } from "@/server/db/types.generated";
import { DomainError } from "@/server/errors";
import { enforceLimit } from "@/server/rate-limit";
import { holdAccount } from "@/server/safety/cases";
import type { Viewer } from "@/server/viewer";

const nothing = z.object({});

// Choices that save themselves -----------------------------------------------------------------------

const privacyPatch = z
  .object({
    discoverable: z.boolean(),
    incognito: z.boolean(),
    location_precision: z.enum(locationPrecisions),
    show_distance: z.boolean(),
    show_recently_active: z.boolean(),
    read_receipts: z.boolean(),
    typing_indicators: z.boolean(),
    personalised_ranking: z.boolean(),
    writing_assistance: z.boolean(),
    message_retention_days: z.literal(messageRetention).nullable(),
  })
  .partial();

/** The database checks what each membership allows, so a crafted request gets no further than a click. */
export const savePrivacy = memberAction({ input: privacyPatch }, async ({ viewer, input }) => {
  if (Object.keys(input).length === 0) return null;
  await asMember(viewer.userId, (tx) => tx.updateTable("privacy_settings").set(input).where("user_id", "=", viewer.userId).execute());
  return null;
});

const notificationPatch = z
  .object({
    discreet: z.boolean(),
    email_matches: z.boolean(),
    email_messages: z.boolean(),
    email_likes: z.boolean(),
    email_news: z.boolean(),
  })
  .partial();

export const saveNotifications = memberAction({ input: notificationPatch }, async ({ viewer, input }) => {
  if (Object.keys(input).length === 0) return null;
  await asMember(viewer.userId, async (tx) => {
    await tx.updateTable("notification_settings").set(input).where("user_id", "=", viewer.userId).execute();
    if (input.email_news !== undefined) await recordConsent(tx, viewer.userId, { marketing: input.email_news });
  });
  return null;
});

export const unblock = memberAction({ input: z.object({ person: z.string().max(40) }) }, async ({ viewer, input }) => {
  await asMember(viewer.userId, (tx) => call(tx, sql`app.unblock_member(app.find_member(${input.person}))`));
  return null;
});

// Security -------------------------------------------------------------------------------------------

/** Asked again before anything that would let somebody holding an unlocked phone take the account. */
async function confirmPassword(viewer: Viewer, password: string): Promise<void> {
  await enforceLimit("password", viewer.userId);
  if (!(await (await auth()).checkPassword(password))) throw new DomainError("password_wrong");
}

const tell = async (viewer: Viewer, variant: "password" | "email" | "two_step_on" | "two_step_off") =>
  asSystem((tx) =>
    queueEmail(tx, { template: "security_change", userId: viewer.userId, locale: viewer.locale, data: { variant, path: "/settings/security" } }),
  );

export const changePassword = memberAction(
  { input: z.object({ current: currentPassword, password: newPassword }) },
  async ({ viewer, input }) => {
    await confirmPassword(viewer, input.current);
    if (input.current === input.password) throw new DomainError("password_reused");
    if (isCommonPassword(input.password, viewer.email)) throw new DomainError("password_common");
    const service = await auth();
    await service.changePassword(input);
    await service.signOutEverywhereElse();
    await recordActivity(viewer.userId, "password_changed");
    await tell(viewer, "password");
    return null;
  },
);

/** Staff accounts need no profile, so they are never finished in the sense that a member's is. */
const unfinished: AccountStatus[] = ["onboarding"];

export const beginTwoStep = memberAction({ input: z.object({ password: currentPassword }), allow: unfinished }, async ({ viewer, input }) => {
  await confirmPassword(viewer, input.password);
  const { uri, secret } = await (await auth()).startSecondFactor();
  return { picture: `data:image/svg+xml;base64,${Buffer.from(renderSVG(uri, { border: 1 })).toString("base64")}`, secret };
});

/** Ten codes, shown once. Only keyed hashes are kept, so nobody can read them back out of the database. */
async function issueRecoveryCodes(viewer: Viewer): Promise<string[]> {
  const codes = Array.from({ length: 10 }, () => randomToken().toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10));
  await asSystem(async (tx) => {
    await holdAccount(tx, viewer.userId);
    await tx.deleteFrom("recovery_codes").where("user_id", "=", viewer.userId).execute();
    await tx
      .insertInto("recovery_codes")
      .values(codes.map((code) => ({ user_id: viewer.userId, code_hash: keyedHash(`${viewer.userId}:${code}`, "recovery-code") })))
      .execute();
  });
  return codes.map((code) => `${code.slice(0, 5)}-${code.slice(5)}`);
}

export const confirmTwoStep = memberAction({ input: z.object({ code: sixDigits }), allow: unfinished }, async ({ viewer, input }) => {
  await enforceLimit("code:check", viewer.userId);
  await (await auth()).confirmSecondFactor(input.code);
  const codes = await issueRecoveryCodes(viewer);
  await recordActivity(viewer.userId, "two_step_on");
  await tell(viewer, "two_step_on");
  return { codes };
});

export const renewRecoveryCodes = memberAction({ input: z.object({ password: currentPassword }) }, async ({ viewer, input }) => {
  await confirmPassword(viewer, input.password);
  if (!viewer.hasSecondFactor) throw new DomainError("not_found");
  return { codes: await issueRecoveryCodes(viewer) };
});

export const removeTwoStep = memberAction({ input: z.object({ password: currentPassword }) }, async ({ viewer, input }) => {
  await confirmPassword(viewer, input.password);
  await (await auth()).removeSecondFactor(viewer.userId);
  await asSystem((tx) => tx.deleteFrom("recovery_codes").where("user_id", "=", viewer.userId).execute());
  await recordActivity(viewer.userId, "two_step_off");
  await tell(viewer, "two_step_off");
  return null;
});

export const endDevice = memberAction({ input: z.object({ session: z.uuid() }) }, async ({ viewer, input }) => {
  if (input.session === viewer.sessionId) throw new DomainError("not_permitted");
  await asMember(viewer.userId, (tx) => call(tx, sql`app.end_session(${input.session}::uuid)`));
  await recordActivity(viewer.userId, "session_ended");
  return null;
});

export const endOtherDevices = memberAction({ input: nothing }, async ({ viewer }) => {
  await (await auth()).signOutEverywhereElse();
  await recordActivity(viewer.userId, "session_ended");
  return null;
});

// Account --------------------------------------------------------------------------------------------

export const chooseLanguage = memberAction({ input: z.object({ locale: z.enum(locales) }) }, async ({ viewer, input }) => {
  await asMember(viewer.userId, (tx) => tx.updateTable("accounts").set({ locale: input.locale }).where("id", "=", viewer.userId).execute());
  // Addresses without a language in them go by this cookie, so it has to change first.
  const { name, ...options } = localeCookie;
  (await cookies()).set(name, input.locale, { ...options, path: "/" });
  return { path: getPathname({ href: "/settings/account", locale: input.locale }) };
});

export const chooseCurrency = memberAction({ input: z.object({ currency: z.enum(currencies) }) }, async ({ viewer, input }) => {
  if (!soldIn(await catalogue()).includes(input.currency)) throw new DomainError("invalid_request");
  await asMember(viewer.userId, (tx) => tx.updateTable("accounts").set({ currency: input.currency }).where("id", "=", viewer.userId).execute());
  return null;
});

export const requestEmailChange = memberAction(
  { input: z.object({ email, password: currentPassword }) },
  async ({ viewer, input }) => {
    await confirmPassword(viewer, input.password);
    if (input.email === viewer.email) {
      throw new z.ZodError([{ code: "custom", path: ["email"], message: "same_email", input: input.email }]);
    }
    await enforceLimit("code:send", viewer.email);
    await (await auth()).requestEmailChange({ email: input.email, locale: await getLocale() });
    // Said whether or not the address is free: whether somebody is a member is theirs to tell.
    return { email: input.email };
  },
);

export const confirmEmailChange = memberAction({ input: z.object({ email, code: sixDigits }) }, async ({ viewer, input }) => {
  await enforceLimit("code:check", viewer.userId);
  const former = viewer.email;
  await (await auth()).confirmEmailChange(input);
  await recordActivity(viewer.userId, "email_changed");
  // To the address it used to be, in case the change was not theirs.
  await asSystem((tx) =>
    queueEmail(tx, {
      template: "security_change", userId: viewer.userId, to: former, locale: viewer.locale, data: { variant: "email", path: "/contact" },
    }),
  );
  return { email: input.email };
});

/** Records what somebody chose. The database works out what that makes their account. */
function standing(userId: string, change: { paused_at: Date | null }) {
  return asSystem(async (tx) => {
    await tx.updateTable("accounts").set(change).where("id", "=", userId).execute();
    await call(tx, sql`app.settle_account(${userId}::uuid)`);
  });
}

export const pauseAccount = memberAction({ input: nothing }, async ({ viewer }) => {
  if (viewer.status !== "active") throw new DomainError("account_unavailable");
  await standing(viewer.userId, { paused_at: new Date() });
  await recordActivity(viewer.userId, "account_paused");
  return redirect({ href: "/account/status", locale: await getLocale() });
});

export const resumeAccount = memberAction({ input: nothing, allow: ["paused"] }, async ({ viewer }) => {
  if (viewer.status === "paused") {
    await standing(viewer.userId, { paused_at: null });
    await recordActivity(viewer.userId, "account_resumed");
  }
  return redirect({ href: "/home", locale: await getLocale() });
});

/**
 * Hides the account at once, stops any payment, and sets the day it is erased. A suspended or
 * banned person may leave as well, but leaving does not undo the decision.
 */
export const deleteAccount = memberAction(
  { input: z.object({ password: currentPassword, consent: z.string().optional() }), allow: ["paused", "suspended", "banned", "onboarding"] },
  async ({ viewer, input }) => {
    await confirmPassword(viewer, input.password);
    await cancelMembership({ userId: viewer.userId, locale: viewer.locale }).catch((error: unknown) => {
      // Most people have nothing to cancel.
      if (!(error instanceof DomainError && error.key === "not_found")) throw error;
    });
    if (input.consent === "withdrawn") await asMember(viewer.userId, (tx) => recordConsent(tx, viewer.userId, { sensitive_data: false }));
    await asSystem(async (tx) => {
      const days = await call<number>(tx, sql`(app.setting('deletion_grace_days'))::integer`);
      const due = new Date(Date.now() + days * 86_400_000);
      await tx
        .updateTable("accounts")
        .set({ deletion_requested_at: new Date(), deletion_due_at: due })
        .where("id", "=", viewer.userId)
        .execute();
      await call(tx, sql`app.settle_account(${viewer.userId}::uuid)`);
      await tx.insertInto("data_requests").values({ user_id: viewer.userId, kind: "deletion" }).execute();
      await queueEmail(tx, {
        template: "deletion_scheduled", userId: viewer.userId, locale: viewer.locale,
        data: { date: regionalFormat(viewer.locale).dateTime(due, "day"), path: "/account/status" },
      });
    });
    await recordActivity(viewer.userId, "deletion_requested");
    return redirect({ href: "/account/status", locale: await getLocale() });
  },
);

export const keepAccount = memberAction({ input: nothing, allow: ["deletion_scheduled"] }, async ({ viewer }) => {
  if (viewer.status === "deletion_scheduled") {
    await asSystem(async (tx) => {
      // Whoever was paused, limited or suspended when they left comes back to exactly that.
      await tx
        .updateTable("accounts")
        .set({ deletion_requested_at: null, deletion_due_at: null })
        .where("id", "=", viewer.userId)
        .execute();
      await call(tx, sql`app.settle_account(${viewer.userId}::uuid)`);
      // Withdrawing consent closed the account. Coming back means giving it again, knowingly.
      const consent = await tx
        .selectFrom("consents").select("granted").where("user_id", "=", viewer.userId).where("document", "=", "sensitive_data")
        .orderBy("recorded_at", "desc").executeTakeFirst();
      if (consent && !consent.granted) await recordConsent(tx, viewer.userId, { sensitive_data: true });
    });
    await recordActivity(viewer.userId, "deletion_cancelled");
  }
  return redirect({ href: "/home", locale: await getLocale() });
});
