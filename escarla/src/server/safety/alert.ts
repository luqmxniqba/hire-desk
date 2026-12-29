import "server-only";
import { defaultLocale } from "@/i18n/config";
import { asSystem, call, sql, type Tx } from "@/server/db";
import { queueEmail } from "@/server/email";
import { env } from "@/server/env";

/**
 * An emergency can't wait for somebody to open the right page. Everyone allowed to act on one is
 * emailed at once, and so is SAFETY_ALERT_EMAIL, which can be the address of an on-call service
 * that rings a phone. Email isn't private, so it carries a reference and a link and nothing else.
 */

type Occasion = "reported" | "escalated" | "waiting";
/**
 * Minutes since the last alert about the same case before there is another. Several reports about
 * one person need one alert; a colleague asking for help is always passed on.
 */
const quiet: Record<Occasion, number> = { reported: 10, escalated: 0, waiting: 30 };

export async function alertTeam(tx: Tx, caseId: string, occasion: Occasion, except?: string): Promise<boolean> {
  const item = await tx.selectFrom("moderation_cases").select(["reference", "priority", "status"]).where("id", "=", caseId).executeTakeFirst();
  if (!item || item.priority !== "emergency" || item.status === "closed") return false;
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
    .where("staff.active", "=", true)
    .where("may.permission", "=", "members.suspend");
  if (except) responders = responders.where("staff.user_id", "<>", except);
  const people = await responders.execute();
  const { safetyAlertEmails } = env();
  const { emergency: hours } = await call<{ emergency: number }>(tx, sql`app.setting('report_response_hours')`);
  // Administration is in English and has no language in its address.
  const email = {
    template: "staff_emergency" as const,
    locale: defaultLocale,
    data: { path: `/admin/cases/${caseId}`, reference: item.reference, hours, ...(occasion === "waiting" ? { variant: "again" } : {}) },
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

/** After a report that is already saved. Whatever goes wrong here must not reach the person who reported. */
export async function alertAbout(reference: string): Promise<void> {
  try {
    await asSystem(async (tx) => {
      const item = await tx.selectFrom("moderation_cases").select("id").where("reference", "=", reference).executeTakeFirst();
      if (item) await alertTeam(tx, item.id, "reported");
    });
  } catch (error) {
    // The scheduled job finds the case and tries again.
    console.error("[safety] the team was not told about", reference, error);
  }
}

/** For the scheduled job: emergencies that nobody has taken, or that were escalated and left. */
export async function remindTeam(): Promise<number> {
  return asSystem(async (tx) => {
    const waiting = await tx
      .selectFrom("moderation_cases")
      .select("id")
      .where("priority", "=", "emergency")
      .where("status", "in", ["open", "escalated"])
      .orderBy("opened_at")
      .execute();
    let repeated = 0;
    for (const { id } of waiting) if (await alertTeam(tx, id, "waiting")) repeated += 1;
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
