import "server-only";
import { sweepDeletedMedia } from "@/server/photos";
import { renewDue, sendReminders } from "@/server/billing/service";
import { asSystem, call, sql } from "@/server/db";
import { deliverQueued } from "@/server/email";
import { isDemo } from "@/server/env";
import { remindTeam } from "@/server/safety/alert";

/**
 * Everything that happens on a clock instead of because somebody asked. Each job is safe to run
 * again at any time, so a missed or doubled run does no harm. See docs/DEPLOYMENT.md, "Scheduled work".
 */
const jobs = {
  emergencies: async () => counted(await remindTeam(), "alert", "repeated"),
  email: async () => counted(await deliverQueued(200), "email", "delivered"),
  memberships: async () => {
    const { renewed, failed, ended } = await renewDue();
    return `${renewed} renewed or started, ${failed} payments failed, ${ended} ended`;
  },
  suspensions: async () => counted(await asSystem((tx) => call<number>(tx, sql`app.lift_expired_suspensions()`)), "suspension", "ended"),
  reminders: async () => counted(await sendReminders(), "reminder", "sent"),
  retention: async () => {
    const { removed, ended } = await asSystem(async (tx) => ({
      removed: await call<Record<string, number>>(tx, sql`app.run_retention(false)`),
      ended: await call<number>(tx, sql`app.clear_ended_sessions()`),
    }));
    const files = await sweepDeletedMedia(1000);
    const total = Object.values(removed).reduce((sum, count) => sum + count, 0);
    return `${counted(total, "record", "removed")}, ${counted(files, "file", "deleted")}, ${counted(ended, "old session", "cleared")}`;
  },
  figures: async () => {
    if (isDemo()) return "Skipped, because the demonstration keeps its sample figures";
    await asSystem(async (tx) => {
      // Yesterday again as well, now that it is over.
      await call(tx, sql`app.capture_metrics((current_date - 1)::date)`);
      await call(tx, sql`app.capture_metrics(current_date)`);
      await call(tx, sql`app.capture_month(date_trunc('month', current_date - 1)::date)`);
      await call(tx, sql`app.capture_month(date_trunc('month', current_date)::date)`);
    });
    return "Counted";
  },
} as const satisfies Record<string, () => Promise<string>>;

export type JobName = keyof typeof jobs;
export const jobNames = Object.keys(jobs) as JobName[];
export const isJobName = (value: unknown): value is JobName => typeof value === "string" && Object.hasOwn(jobs, value);

const counted = (count: number, noun: string, done: string) => `${count} ${noun}${count === 1 ? "" : "s"} ${done}`;

export type JobResult = { job: JobName; ok: boolean; detail: string };

/** Runs one job and records how it went. Two runs of the same job never overlap. */
export async function runJob(job: JobName): Promise<JobResult> {
  const id = await asSystem(async (tx) => {
    await sql`select pg_advisory_xact_lock(hashtextextended(${`job:${job}`}, 0))`.execute(tx);
    const running = await tx
      .selectFrom("job_runs")
      .select("id")
      .where("job", "=", job)
      .where("finished_at", "is", null)
      .where("started_at", ">", new Date(Date.now() - 15 * 60_000))
      .executeTakeFirst();
    if (running) return null;
    return (await tx.insertInto("job_runs").values({ job }).returning("id").executeTakeFirstOrThrow()).id;
  });
  if (id === null) return { job, ok: true, detail: "Already running" };

  let result: JobResult;
  try {
    result = { job, ok: true, detail: await jobs[job]() };
  } catch (error) {
    const reference = crypto.randomUUID().slice(0, 8);
    console.error(`[job] ${job} failed ${reference}`, error);
    result = { job, ok: false, detail: `Failed. Look for ${reference} in the server log.` };
  }
  await asSystem((tx) =>
    tx.updateTable("job_runs").set({ finished_at: new Date(), ok: result.ok, detail: result.detail }).where("id", "=", id).execute(),
  );
  return result;
}
