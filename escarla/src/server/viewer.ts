import "server-only";
import { getLocale } from "next-intl/server";
import { headers } from "next/headers";
import { cache } from "react";
import { redirect } from "@/i18n/navigation";
import { isLocale, defaultLocale, type Locale } from "@/i18n/config";
import type { Entitlements, Plan } from "@/lib/vocabulary";
import { openAccount } from "@/server/account";
import { currentSession, type Session } from "@/server/auth";
import { asMember, call, sql } from "@/server/db";
import type { AccountStatus, StaffRole } from "@/server/db/types.generated";
import { DomainError } from "@/server/errors";

type ViewerRecord = {
  status: AccountStatus;
  onboarding_step: string;
  locale: string;
  currency: string;
  country: string;
  is_demo: boolean;
  suspended_until: string | null;
  deletion_due_at: string | null;
  onboarded_at: string | null;
  display_name: string | null;
  public_id: string | null;
  verified: boolean;
  plan: Plan;
  entitlements: Entitlements;
  photo: { id: string; veil: string } | null;
  staff: { role: StaffRole; name: string; permissions: string[] } | null;
  unread_notifications: number;
  unread_conversations: number;
};

export type Viewer = Session & {
  status: AccountStatus;
  onboardingStep: string;
  locale: Locale;
  currency: string;
  country: string;
  isDemo: boolean;
  suspendedUntil: Date | null;
  deletionDueAt: Date | null;
  displayName: string | null;
  publicId: string | null;
  verified: boolean;
  plan: Plan;
  entitlements: Entitlements;
  photo: { id: string; veil: string } | null;
  staff: ViewerRecord["staff"];
  unreadNotifications: number;
  unreadConversations: number;
};

const readRecord = (userId: string) =>
  asMember(userId, (tx) => call<ViewerRecord | null>(tx, sql`app.viewer()`));

/**
 * The signed-in member, or null. A session that still owes its second step does not count as
 * signed in, so nothing downstream has to remember to check.
 */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const session = await currentSession();
  if (!session || (session.hasSecondFactor && session.aal !== "aal2")) return null;
  let record = await readRecord(session.userId);
  if (!record) {
    const locale = await getLocale().catch(() => defaultLocale);
    await openAccount(session.userId, isLocale(locale) ? locale : defaultLocale);
    record = await readRecord(session.userId);
    if (!record) return null;
  }
  return {
    ...session,
    status: record.status,
    onboardingStep: record.onboarding_step,
    locale: isLocale(record.locale) ? record.locale : defaultLocale,
    currency: record.currency.trim(),
    country: record.country.trim(),
    isDemo: record.is_demo,
    suspendedUntil: record.suspended_until ? new Date(record.suspended_until) : null,
    deletionDueAt: record.deletion_due_at ? new Date(record.deletion_due_at) : null,
    displayName: record.display_name,
    publicId: record.public_id,
    verified: record.verified,
    plan: record.plan,
    entitlements: record.entitlements,
    photo: record.photo,
    staff: record.staff,
    unreadNotifications: record.unread_notifications,
    unreadConversations: record.unread_conversations,
  };
});

/** Where someone in each state belongs. "Active" and "restricted" members use the app itself. */
const homes: Partial<Record<AccountStatus, string>> = {
  onboarding: "/welcome",
  paused: "/account/status",
  suspended: "/account/status",
  banned: "/account/status",
  deletion_scheduled: "/account/status",
};

export async function signInPath(): Promise<string> {
  const here = (await headers()).get("x-escarla-path");
  const session = await currentSession();
  const base = session ? "/sign-in/two-step" : "/sign-in";
  return here && here !== "/" ? `${base}?next=${encodeURIComponent(here)}` : base;
}

/** For pages. Sends anyone who should not be here to where they should be. */
export async function requireViewer(options: { allow?: AccountStatus[] } = {}): Promise<Viewer> {
  const viewer = await getViewer();
  const locale = await getLocale();
  if (!viewer) return redirect({ href: await signInPath(), locale });
  const home = homes[viewer.status];
  if (home && !options.allow?.includes(viewer.status)) return redirect({ href: home, locale });
  return viewer;
}

/** For actions and route handlers, which refuse rather than redirect. */
export async function demandViewer(options: { allow?: AccountStatus[] } = {}): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) throw new DomainError("signed_out");
  const usable = viewer.status === "active" || viewer.status === "restricted";
  if (!usable && !options.allow?.includes(viewer.status)) {
    throw new DomainError(viewer.status === "onboarding" ? "onboarding_incomplete" : "account_unavailable");
  }
  return viewer;
}
