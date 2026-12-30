import "server-only";
import { asStaff, sql } from "@/server/db";
import { removalDue } from "@/server/safety/removal";
import { canStaff } from "@/server/staff";
import type { Viewer } from "@/server/viewer";
import { plural } from "./words";

export type Queue = { href: string; name: string; waiting: number; note: string; due: string | null; emergencies?: number };

/** Working days, for the promise that an appeal is answered within five of them. */
export function afterWorkingDays(from: Date, days: number): Date {
  const date = new Date(from);
  for (let left = days; left > 0; ) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (![0, 6].includes(date.getUTCDay())) left -= 1;
  }
  return date;
}

/**
 * What has arrived in a case that nobody on the team has done anything with since: a message from
 * whoever reported it, or the answer to an identity check. For a query that calls cases `c`.
 */
export const news = sql<"replied" | "check_answered" | null>`(
  select came.kind from app.case_events came
  where came.case_id = c.id and came.kind in ('replied', 'check_answered') and came.actor_id is null and not exists (
    select 1 from app.case_events since where since.case_id = c.id and since.id > came.id and since.actor_id is not null
  )
  order by came.id desc limit 1
)`;

const iso = (date: Date | string | null | undefined) => (date ? new Date(date).toISOString() : null);

/** Everything a person has to do, for the areas this member of staff looks after. */
export async function readQueues(viewer: Viewer): Promise<Queue[]> {
  const may = (permission: string) => canStaff(viewer, permission);
  return asStaff(viewer.userId, async (tx) => {
    const queues: Queue[] = [];
    if (may("reports.read")) {
      const row = await tx
        .selectFrom("moderation_cases")
        .select(({ fn }) => [
          fn.countAll<number>().as("open"),
          fn.countAll<number>().filterWhere("status", "=", "open").as("unanswered"),
          fn.countAll<number>().filterWhere("priority", "=", "emergency").filterWhere("status", "=", "open").as("emergencies"),
          fn.min("due_at").filterWhere("status", "=", "open").as("due"),
        ])
        .where("status", "<>", "closed")
        .executeTakeFirstOrThrow();
      const heard = await tx
        .selectFrom("moderation_cases as c")
        .select(({ fn }) => fn.countAll<number>().as("n"))
        .where("c.status", "<>", "closed")
        .where(news, "is not", null)
        .executeTakeFirstOrThrow();
      const up = await tx
        .selectFrom("moderation_cases as c")
        .select(({ fn }) => [fn.countAll<number>().as("n"), fn.min("c.remove_by").as("by")])
        .where(removalDue, "is not", null)
        .executeTakeFirstOrThrow();
      const notes = [
        ...(Number(up.n) > 0 ? [`${plural(Number(up.n), "picture has", "pictures have")} to come down`] : []),
        ...(Number(row.unanswered) > 0 ? [`${plural(Number(row.unanswered), "hasn’t", "haven’t")} had a first response`] : []),
        ...(Number(heard.n) > 0 ? [`${plural(Number(heard.n), "has", "have")} something new`] : []),
      ];
      queues.push({
        href: "/admin/cases", name: "Cases", waiting: Number(row.open), emergencies: Number(row.emergencies),
        due: iso([row.due, up.by].filter((date) => date !== null).sort((one, other) => +new Date(one) - +new Date(other))[0]),
        note: notes.join(", ") || "All have had a first response",
      });
    }
    if (may("cases.manage")) {
      const held = await tx.selectFrom("messages").select(({ fn }) => [fn.countAll<number>().as("n"), fn.min("created_at").as("first")]).where("state", "=", "held").executeTakeFirstOrThrow();
      queues.push({ href: "/admin/messages", name: "Held messages", waiting: Number(held.n), note: "Stopped before they were delivered", due: null });
      const photos = await tx.selectFrom("photos").select(({ fn }) => fn.countAll<number>().as("n")).where("status", "=", "pending").where("removed_at", "is", null).executeTakeFirstOrThrow();
      queues.push({ href: "/admin/photographs", name: "Photographs", waiting: Number(photos.n), note: "Not shown to anyone until somebody has looked", due: null });
    }
    if (may("verification.decide")) {
      const checks = await tx.selectFrom("verifications").select(({ fn }) => [fn.countAll<number>().as("n"), fn.min("started_at").as("first")]).where("status", "=", "needs_review").executeTakeFirstOrThrow();
      queues.push({
        href: "/admin/identity", name: "Identity checks", waiting: Number(checks.n), note: "The specialist couldn’t decide",
        // Members are told "usually within a day".
        due: checks.first ? new Date(new Date(checks.first).getTime() + 864e5).toISOString() : null,
      });
    }
    if (may("risk.read")) {
      const alerts = await tx.selectFrom("risk_signals").select(({ fn }) => [fn.countAll<number>().as("n"), fn.max("score").as("top")]).where("status", "=", "open").executeTakeFirstOrThrow();
      queues.push({ href: "/admin/alerts", name: "Alerts", waiting: Number(alerts.n), note: `The strongest scores ${alerts.top ?? 0} of 100`, due: null });
    }
    if (may("appeals.decide")) {
      const appeals = await tx.selectFrom("appeals").select(({ fn }) => [fn.countAll<number>().as("n"), fn.min("created_at").as("first")]).where("status", "in", ["submitted", "in_review"]).executeTakeFirstOrThrow();
      queues.push({
        href: "/admin/appeals", name: "Appeals", waiting: Number(appeals.n), note: "Promised within five working days",
        due: appeals.first ? afterWorkingDays(new Date(appeals.first), 5).toISOString() : null,
      });
    }
    if (may("support.read")) {
      const tickets = await tx
        .selectFrom("support_tickets")
        .select(({ fn }) => [fn.countAll<number>().as("n"), fn.countAll<number>().filterWhere("priority", "<>", "routine").as("first")])
        .where("status", "=", "open")
        .where("case_id", "is", null)
        .executeTakeFirstOrThrow();
      queues.push({
        href: "/admin/support", name: "Support requests", waiting: Number(tickets.n), due: null,
        note: Number(tickets.first) > 0 ? `${plural(Number(tickets.first), "needs", "need")} an answer first` : "In the order they arrived",
      });
    }
    if (may("billing.refund")) {
      const refunds = await tx.selectFrom("refund_requests").select(({ fn }) => [fn.countAll<number>().as("n"), fn.min("due_at").as("due")]).where("status", "=", "submitted").executeTakeFirstOrThrow();
      queues.push({ href: "/admin/refunds", name: "Refund requests", waiting: Number(refunds.n), note: "Answered within 14 days", due: iso(refunds.due) });
    }
    if (may("system.read")) {
      const stuck = await tx.selectFrom("email_outbox").select(({ fn }) => fn.countAll<number>().as("n")).where("status", "=", "failed").where("created_at", ">", sql<Date>`now() - interval '7 days'`).executeTakeFirstOrThrow();
      if (Number(stuck.n) > 0) queues.push({ href: "/admin/system", name: "Undelivered email", waiting: Number(stuck.n), note: "Gave up after five attempts", due: null });
    }
    return queues;
  });
}
