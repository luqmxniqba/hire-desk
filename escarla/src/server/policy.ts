import "server-only";
import { cache } from "react";
import { asSystem, call, sql } from "@/server/db";

export const retentionKeys = [
  "abandoned_registrations",
  "ended_conversations",
  "notifications",
  "account_activity",
  "active_days",
  "email_outbox",
  "unsuccessful_verifications",
  "closed_reports",
  "support_requests",
  "payment_records",
  "audit_log",
] as const;
export type RetentionKey = (typeof retentionKeys)[number];

/**
 * The figures our published policies quote. They are read from the same settings that drive the
 * system, so what the documents promise and what the software does cannot drift apart.
 */
export const policyFacts = cache(async () =>
  asSystem(async (tx) => {
    const rows = await tx.selectFrom("retention_policies").select(["key", "retain_days"]).execute();
    const days = new Map(rows.map((row) => [row.key, row.retain_days]));
    const responseHours = await call<{ emergency: number; urgent: number; routine: number }>(
      tx,
      sql`app.setting('report_response_hours')`,
    );
    return {
      responseHours,
      retention: retentionKeys.flatMap((key) => (days.has(key) ? [{ key, days: days.get(key)! }] : [])),
    };
  }),
);
