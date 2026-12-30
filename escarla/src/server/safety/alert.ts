import "server-only";
import { defaultLocale } from "@/i18n/config";
import { regionalFormat } from "@/i18n/format";
import { asSystem, call, sql, type Tx } from "@/server/db";
import { queueEmail } from "@/server/email";
import { env } from "@/server/env";
import { removalDue } from "./removal";

/**
 * An emergency can't wait for somebody to open the right page. Everyone allowed to act on one is
 * emailed at once, and so is SAFETY_ALERT_EMAIL, which can be the address of an on-call service
 * that rings a phone. Email isn't private, so it carries a reference and a link and nothing else.
 *
 * An intimate picture that somebody wants gone has a deadline set by law. Reviewers hear about it
 * straight away, and on the last day everybody does, the on-call address too, until it is settled.
 */

type Occasion = "reported" | "escalated" | "replied" | "waiting" | "deadline";
/**
 * Minutes since the last alert about the same case before there is another. Several reports about
 * one person need one alert. A colleague asking for help, and a new message from whoever reported
 * it, are always passed on.
 */
const quiet: Record<Occasion, number> = { reported: 10, escalated: 0, replied: 0, waiting: 30, deadline: 360 };
const wording: Partial<Record<Occasion, string>> = { replied: "reply", waiting: "again" };

export async function alertTeam(tx: Tx, caseId: string, occasion: Occasion, except?: string): Promise<boolean> {
  const item = await tx.selectFrom("moderation_cases as c").select(["c.reference", "c.priority", "c.status", "c.assigned_to", removalDue.as("removal")]).where("c.id", "=", caseId).executeTakeFirst();
  if (!item || item.status === "closed") return false;
  const emergency = item.priority === "emergency";
  if (!emergency && !item.removal) return false;
  const earlier = await tx
    .selectFrom("case_events")
    .select("id")
    .where("case_id", "=", caseId)
    .where("kind", "=", "alerted")
    .where("created_at", ">", sql<Date>`now() - make_interval(mins => ${quiet[occasion]})`)
    .executeTakeFirst();
  if (earlier) return false;

  let responders = tx
    .selectFrom("staff")
    .innerJoin("role_permissions as may", "may.role", "staff.role")
    .select("staff.user_id")
    .distinct()
    .where("staff.active", "=", true)
    .where((is) => is.or([is("may.permission", "=", emergency ? "members.suspend" : "cases.manage"), is("staff.user_id", "=", item.assigned_to)]));
  if (except) responders = responders.where("staff.user_id", "<>", except);
  const people = await responders.execute();
  const safetyAlertEmails = emergency || occasion === "deadline" ? env().safetyAlertEmails : [];
  const { emergency: hours } = await call<{ emergency: number }>(tx, sql`app.setting('report_response_hours')`);
  const variant = item.removal && (!emergency || occasion === "deadline") ? "removal" : wording[occasion];
  // Administration is in English and has no language in its address.
  const email = {
    template: "staff_emergency" as const,
    locale: defaultLocale,
    data: {
      path: `/admin/cases/${caseId}`, reference: item.reference, hours,
      ...(variant ? { variant } : {}),
      ...(item.removal ? { by: regionalFormat(defaultLocale).dateTime(new Date(item.removal), "moment") } : {}),
    },
  };
  for (const { user_id } of people) await queueEmail(tx, { ...email, userId: user_id });
  for (const to of safetyAlertEmails) await queueEmail(tx, { ...email, userId: null, to });

  if (people.length + safetyAlertEmails.length === 0) console.error("[safety] nobody to tell about", item.reference);
  await tx
    .insertInto("case_events")
    .values({ case_id: caseId, kind: "alerted", body: told(people.length, safetyAlertEmails.length) })
    .execute();
  return true;
}

/** After a report that is already saved, by its case's reference. */
export const alertAboutReport = (reference: string) =>
  quietly(reference, async (tx) => {
    const item = await tx.selectFrom("moderation_cases").select("id").where("reference", "=", reference).executeTakeFirst();
    if (item) await alertTeam(tx, item.id, "reported");
  });

/** After a message to Support, which may be about a report. */
export const alertAboutMessage = (ticket: string) =>
  quietly(ticket, async (tx) => {
    const found = await tx.selectFrom("support_tickets").select("case_id").where("id", "=", ticket).executeTakeFirst();
    if (found?.case_id) await alertTeam(tx, found.case_id, "replied");
  });

/** Whatever goes wrong here must not reach the person who wrote. The scheduled job finds the case and tries again. */
async function quietly(about: string, work: (tx: Tx) => Promise<void>): Promise<void> {
  try {
    await asSystem(work);
  } catch (error) {
    console.error("[safety] the team was not told about", about, error);
  }
}

/** For the scheduled job: emergencies that nobody has taken or that were escalated and left, and pictures due to come down within a day. */
export async function remindTeam(): Promise<number> {
  return asSystem(async (tx) => {
    const waiting = await tx
      .selectFrom("moderation_cases")
      .select("id")
      .where("priority", "=", "emergency")
      .where("status", "in", ["open", "escalated"])
      .orderBy("opened_at")
      .execute();
    const due = await tx
      .selectFrom("moderation_cases as c")
      .select("c.id")
      .where("c.remove_by", "<", sql<Date>`now() + interval '1 day'`)
      .where(removalDue, "is not", null)
      .execute();
    let repeated = 0;
    for (const { id } of waiting) if (await alertTeam(tx, id, "waiting")) repeated += 1;
    for (const { id } of due) if (await alertTeam(tx, id, "deadline")) repeated += 1;
    return repeated;
  });
}

function told(people: number, addresses: number): string {
  const parts = [
    ...(people > 0 ? [people === 1 ? "1 colleague" : `${people} colleagues`] : []),
    ...(addresses > 0 ? [addresses === 1 ? "the on-call address" : `${addresses} on-call addresses`] : []),
  ];
  return parts.length > 0 ? `Emailed to ${parts.join(" and ")}.` : "There was nobody to email.";
}
