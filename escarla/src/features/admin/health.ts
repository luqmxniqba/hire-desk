import "server-only";
import { assistantConnected } from "@/server/assist/client";
import { paymentProvider } from "@/server/billing/provider";
import { asStaff, sql } from "@/server/db";
import { env, isDemo } from "@/server/env";
import { jobNames } from "@/server/jobs";
import { verificationProvider } from "@/server/verification";
import type { Viewer } from "@/server/viewer";
import type { Tone } from "./ui";

export type Check = { name: string; tone: Tone; state: string; detail: string };

/** Hours without a run before a job counts as late. */
const patience: Record<string, number> = { emergencies: 25, email: 25, memberships: 25, suspensions: 25, reminders: 49, retention: 49, figures: 49 };

/** Whether anybody hears about an emergency when nobody is looking at this site. */
function alerts(people: number, onCall: number, canWrite: boolean): Check {
  const name = "Emergency alerts";
  const reach = `${people} ${people === 1 ? "colleague" : "colleagues"}${onCall > 0 ? " and an on-call address" : ""}`;
  if (isDemo()) return { name, tone: "neutral", state: "Written, not sent", detail: `Would go to ${reach}` };
  if (!canWrite || people + onCall === 0) return { name, tone: "danger", state: "Nobody would be told", detail: canWrite ? "Add a safety lead under Staff" : "Email isn’t connected" };
  return onCall > 0
    ? { name, tone: "positive", state: "Ready", detail: `Emailed to ${reach}` }
    : { name, tone: "caution", state: "Email only", detail: `Emailed to ${reach}. Set SAFETY_ALERT_EMAIL to an on-call service, so that a phone rings at night` };
}

export async function readHealth(viewer: Viewer) {
  const { email, supabase, serverless, cronSecret, safetyAlertEmails } = env();
  const started = performance.now();
  const { mail, runs, responders, reachable } = await asStaff(viewer.userId, async (tx) => {
    await sql`select 1`.execute(tx);
    const reached = performance.now() - started;
    return {
      reachable: reached,
      mail: await tx.selectFrom("email_outbox").select(({ fn }) => ["status", fn.countAll<number>().as("n"), fn.min("created_at").as("oldest")]).where("created_at", ">", sql<Date>`now() - interval '7 days'`).groupBy("status").execute(),
      responders: await tx.selectFrom("staff").innerJoin("role_permissions as may", "may.role", "staff.role").select("staff.user_id").where("staff.active", "=", true).where("may.permission", "=", "members.suspend").execute(),
      runs: await tx.selectFrom("job_runs").selectAll().distinctOn("job").orderBy("job").orderBy("started_at", "desc").execute(),
    };
  });
  const sent = (status: string) => Number(mail.find((row) => row.status === status)?.n ?? 0);
  const identity = verificationProvider();
  const payments = paymentProvider();
  const simulated = (what: string): Check["state"] => `Simulated ${what}`;
  const checks: Check[] = [
    { name: "Database", tone: reachable > 800 ? "caution" : "positive", state: `Answering in ${Math.max(1, Math.round(reachable))} ms`, detail: supabase ? "Supabase" : env().databaseUrl ? "PostgreSQL" : "Built into this server, for the demonstration" },
    { name: "Photographs", tone: "positive", state: "Working", detail: supabase ? "A private Supabase bucket" : "A folder on this server, for the demonstration" },
    serverless && !supabase
      ? { name: "Live updates", tone: "caution", state: "Within one server only", detail: "New messages may need a refresh. A live service uses Supabase Realtime." }
      : { name: "Live updates", tone: "positive", state: "Working", detail: supabase ? "Supabase Realtime" : "From this server" },
    email
      ? { name: "Email", tone: sent("failed") > 0 ? "danger" : sent("queued") > 20 ? "caution" : "positive", state: sent("failed") > 0 ? `${sent("failed")} couldn’t be delivered this week` : "Sending", detail: `${sent("sent")} sent this week, ${sent("queued")} waiting` }
      : { name: "Email", tone: "neutral", state: isDemo() ? "Not sent" : "Not connected", detail: isDemo() ? `${sent("simulated")} written this week, kept in the demonstration mailbox` : "Members can’t confirm an address or reset a password until it is" },
    alerts(responders.length, safetyAlertEmails.length, email !== null),
    { name: "Identity checks", tone: !identity ? "danger" : identity.name === "simulated" ? "neutral" : "positive", state: !identity ? "Not connected" : identity.name === "simulated" ? simulated("checks") : "Connected", detail: identity?.name === "simulated" ? "Nobody’s identity is really confirmed" : "" },
    { name: "Payments", tone: !payments ? "danger" : payments.simulated ? "neutral" : "positive", state: !payments ? "Not connected" : payments.simulated ? simulated("payments") : "Connected", detail: payments?.simulated ? "No money moves" : "" },
    { name: "Writing and translation", tone: assistantConnected() ? "positive" : "neutral", state: assistantConnected() ? "An AI model is connected" : "Rules only", detail: assistantConnected() ? "" : "Suggestions come from simple rules, and translation is off" },
  ];
  const last = new Map(runs.map((run) => [run.job, run]));
  const jobs = jobNames.map((job) => {
    const run = last.get(job);
    const late = run ? Date.now() - run.started_at.getTime() > patience[job]! * 36e5 : false;
    return { job, at: run?.started_at ?? null, ok: run?.ok ?? null, detail: run?.detail ?? "", late, running: Boolean(run && !run.finished_at) };
  });
  return { checks, jobs, scheduled: Boolean(cronSecret) };
}
