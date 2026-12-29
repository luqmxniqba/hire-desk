"use server";

import { z } from "zod";
import { defaultLocale, isLocale } from "@/i18n/config";
import type { EvidenceLine } from "@/features/safety/source";
import { photoRefusals, plans, reportCategories } from "@/lib/vocabulary";
import { staffAction } from "@/server/action";
import { summariseCase } from "@/server/assist/moderation";
import { auth } from "@/server/auth";
import { cancelMembership, settleRefund } from "@/server/billing/service";
import { keyedHash, unsealOrNull } from "@/server/crypto";
import { asStaff, asSystem, call, rowsOf, sql } from "@/server/db";
import { enforcementKindValues, staffRoleValues } from "@/server/db/types.generated";
import { queueEmail } from "@/server/email";
import { isDemo } from "@/server/env";
import { DomainError } from "@/server/errors";
import { isJobName, runJob, type JobResult } from "@/server/jobs";
import { emailNotice } from "@/server/notices";
import { conversationTopic, publish, userTopic } from "@/server/realtime";
import { alertTeam } from "@/server/safety/alert";
import { openCase } from "@/server/safety/cases";
import { staffMediaUrl } from "@/server/staff-media";
import { caseFacts } from "./case-facts";
import { tell } from "./tell";

const id = z.uuid();
const reason = z.string({ error: "reason" }).trim().min(8, "reason").max(1000, "too_long");
const yes = z.enum(["yes", "no"]).optional().transform((value) => value === "yes");
const optionalText = (max: number) => z.string().trim().max(max, "too_long").optional().transform((value) => value || null);

// Members ------------------------------------------------------------------------------------------

export const findByEmail = staffAction(
  { permission: "members.read", input: z.object({ email: z.email("email") }) },
  async ({ viewer, input }) => ({ id: await asStaff(viewer.userId, (tx) => call<string | null>(tx, sql`app.find_account(${input.email})`)) }),
);

export const revealContact = staffAction(
  { permission: "members.contact_reveal", input: z.object({ member: id, reason }) },
  async ({ viewer, input }) => {
    const [row] = await asStaff(viewer.userId, (tx) =>
      rowsOf<{ email: string; birth_date: string | null }>(tx, sql`app.reveal_contact(${input.member}::uuid, ${input.reason})`),
    );
    if (!row) throw new DomainError("not_found");
    return { email: row.email, birthDate: row.birth_date };
  },
);

export const enforce = staffAction(
  {
    // Warnings need only cases.manage; the database asks for members.suspend for anything stronger.
    permission: "cases.manage",
    input: z
      .object({
        member: id,
        case: id.optional(),
        kind: z.enum(enforcementKindValues, "choose_one"),
        category: z.enum(reportCategories, "choose_one"),
        days: z.preprocess((value) => (value === "" ? undefined : value), z.coerce.number().int().min(1).max(365).optional()),
        message: z.string().trim().max(1000, "too_long").default(""),
        reason,
      })
      .refine(({ kind, message }) => kind === "reinstatement" || message.length >= 20, { path: ["message"], message: "too_short" })
      .refine(({ kind, days }) => kind !== "suspension" || days !== undefined, { path: ["days"], message: "required" }),
  },
  async ({ viewer, input }) => {
    await asStaff(viewer.userId, (tx) =>
      call(tx, sql`app.enforce(${input.member}::uuid, ${input.kind}::app.enforcement_kind, ${input.category}::app.report_category,
        ${input.message}, ${input.reason}, ${input.case ?? null}::uuid, ${input.kind === "suspension" || input.kind === "restriction" ? (input.days ?? null) : null}::integer)`),
    );
    if (input.kind === "ban") await afterClosing(input.member);
    if (input.kind === "reinstatement") await allowBack(input.member);
    await tell(input.member, "safety_decision", { path: "/account/status" });
    return null;
  },
);

/** A closed account can't be reopened under the same address, stay signed in or be charged again. */
async function afterClosing(member: string): Promise<void> {
  const locale = await asSystem(async (tx) => {
    const email = await call<string | null>(tx, sql`app.account_email(${member}::uuid)`);
    if (email) {
      await tx
        .insertInto("denied_identifiers")
        .values({ identifier_hash: keyedHash(email, "denied:email"), kind: "email" })
        .onConflict((conflict) => conflict.column("identifier_hash").doNothing())
        .execute();
    }
    return (await tx.selectFrom("accounts").select("locale").where("id", "=", member).executeTakeFirst())?.locale;
  });
  await (await auth()).endAllSessions(member);
  try {
    await cancelMembership({ userId: member, locale: isLocale(locale) ? locale : defaultLocale });
  } catch (error) {
    if (!(error instanceof DomainError)) throw error; // They had no membership to cancel.
  }
}

async function allowBack(member: string): Promise<void> {
  await asSystem(async (tx) => {
    const email = await call<string | null>(tx, sql`app.account_email(${member}::uuid)`);
    if (email) await tx.deleteFrom("denied_identifiers").where("identifier_hash", "=", keyedHash(email, "denied:email")).execute();
  });
}

// Identity and photographs ---------------------------------------------------------------------------

export const decideVerification = staffAction(
  { permission: "verification.decide", input: z.object({ verification: id, member: id, decision: z.enum(["approve", "decline"]), note: reason }) },
  async ({ viewer, input }) => {
    const approved = input.decision === "approve";
    await asStaff(viewer.userId, (tx) => call(tx, sql`app.decide_verification(${input.verification}::uuid, ${approved}, ${input.note})`));
    await tell(input.member, "verification_result", { variant: approved ? "verified" : "failed", path: approved ? "/home" : "/welcome/verify" });
    return null;
  },
);

export const openPhotographs = staffAction(
  { permission: "cases.manage", input: z.object({ photos: z.array(id).min(1).max(60), reason }) },
  async ({ viewer, input }) => {
    const rows = await asStaff(viewer.userId, (tx) =>
      rowsOf<{ id: string; storage_key: string }>(tx, sql`app.open_photographs(${input.photos}::uuid[], ${input.reason})`),
    );
    return Object.fromEntries(rows.map((row) => [row.id, staffMediaUrl(viewer.userId, row.storage_key)]));
  },
);

export const reviewPhoto = staffAction(
  {
    permission: "cases.manage",
    input: z.object({ photo: id, decision: z.enum(["approve", "decline"]), why: z.enum(photoRefusals, "choose_one").optional() })
      .refine(({ decision, why }) => decision === "approve" || why, { path: ["why"], message: "choose_one" }),
  },
  async ({ viewer, input }) => {
    const owner = await asStaff(viewer.userId, async (tx) => {
      await call(tx, sql`app.review_photo(${input.photo}::uuid, ${input.decision === "approve"}, ${input.why ?? null})`);
      return (await tx.selectFrom("photos").select("user_id").where("id", "=", input.photo).executeTakeFirst())?.user_id;
    });
    if (owner) publish({ topic: userTopic(owner), event: "notification", payload: {} });
    return null;
  },
);

// Cases ----------------------------------------------------------------------------------------------

export const caseStep = staffAction(
  {
    permission: "cases.manage",
    input: z.object({
      case: id,
      step: z.enum(["assign", "note", "escalate", "close", "reopen"]),
      assignee: z.preprocess((value) => (value === "" ? undefined : value), id.optional()),
      note: z.string().trim().max(1000, "too_long").default(""),
    }).refine(({ step, note }) => step === "assign" || note.length >= 8, { path: ["note"], message: "reason" }),
  },
  async ({ viewer, input }) => {
    const { reopened, reporters } = await asStaff(viewer.userId, async (tx) => ({
      reopened: await call<string | null>(tx, sql`app.update_case(${input.case}::uuid, ${input.step}, ${input.note}, ${input.assignee ?? null}::uuid)`),
      reporters: input.step === "close" ? await tx.selectFrom("reports").select("reporter_id").distinct().where("case_id", "=", input.case).execute() : [],
    }));
    if (input.step === "escalate") await asSystem((tx) => alertTeam(tx, input.case, "escalated", viewer.userId));
    if (reopened) await tell(reopened, "account_reopened", { path: "/home" });
    for (const { reporter_id: reporter } of reporters) if (reporter) publish({ topic: userTopic(reporter), event: "notification", payload: {} });
    return null;
  },
);

export const summarise = staffAction({ permission: "cases.manage", input: z.object({ case: id }) }, async ({ viewer, input }) => {
  const facts = await caseFacts(viewer, input.case);
  if (!facts) throw new DomainError("not_found");
  const summary = await summariseCase(facts);
  await asStaff(viewer.userId, (tx) =>
    tx.updateTable("moderation_cases").set({ suggested_summary: summary.text }).where("id", "=", input.case).execute(),
  );
  return summary;
});

export const openEvidence = staffAction(
  { permission: "evidence.read", input: z.object({ report: id, reason }) },
  async ({ viewer, input }) => {
    const [row] = await asStaff(viewer.userId, (tx) =>
      rowsOf<{ sealed: string | null; media: string | null }>(tx, sql`app.read_evidence(${input.report}::uuid, ${input.reason})`),
    );
    if (!row) throw new DomainError("not_found");
    const opened = unsealOrNull(row.sealed, "evidence", "report");
    return {
      lines: opened ? (JSON.parse(opened) as EvidenceLine[]) : [],
      picture: row.media ? staffMediaUrl(viewer.userId, row.media) : null,
    };
  },
);

export const decideAppeal = staffAction(
  { permission: "appeals.decide", input: z.object({ appeal: id, member: id, decision: z.enum(["uphold", "overturn"], "choose_one"), note: reason }) },
  async ({ viewer, input }) => {
    const overturn = input.decision === "overturn";
    await asStaff(viewer.userId, (tx) => call(tx, sql`app.decide_appeal(${input.appeal}::uuid, ${overturn}, ${input.note})`));
    const closed = await asSystem((tx) => tx.selectFrom("accounts").select("status").where("id", "=", input.member).executeTakeFirst());
    if (overturn && closed?.status !== "banned") await allowBack(input.member);
    await tell(input.member, "appeal_decision", { path: "/account/status" });
    return null;
  },
);

// Alerts and held messages -----------------------------------------------------------------------------

export const reviewSignal = staffAction(
  { permission: "risk.manage", input: z.object({ signal: id, status: z.enum(["actioned", "dismissed"]), note: reason }) },
  async ({ viewer, input }) => {
    await asStaff(viewer.userId, (tx) => call(tx, sql`app.review_signal(${input.signal}::uuid, ${input.status}::app.signal_status, ${input.note})`));
    return null;
  },
);

const categoryFor = {
  payment_solicitation: "soliciting_payment", duplicate_photo: "stolen_photographs", velocity: "scam_or_fraud", copied_messages: "scam_or_fraud",
  suspicious_link: "scam_or_fraud", off_platform_pressure: "scam_or_fraud", possible_minor: "underage", coercive_language: "harassment", profile_text: "soliciting_payment",
} as const;

/** Turns an alert into a case, where it gets a deadline and a history. */
export const caseFromSignal = staffAction(
  { permission: "cases.manage", input: z.object({ signal: id, note: reason }) },
  async ({ viewer, input }) => {
    const signal = await asStaff(viewer.userId, (tx) =>
      tx.selectFrom("risk_signals").select(["user_id", "kind"]).where("id", "=", input.signal).where("status", "=", "open").executeTakeFirst(),
    );
    if (!signal) throw new DomainError("not_found");
    const opened = await asSystem(async (tx) => {
      const found = await openCase(tx, { subjectId: signal.user_id, category: categoryFor[signal.kind], details: input.note, by: viewer.userId });
      await tx.updateTable("risk_signals").set({ status: "actioned", reviewed_at: new Date(), reviewed_by: viewer.userId }).where("id", "=", input.signal).execute();
      return found;
    });
    await asStaff(viewer.userId, (tx) => call(tx, sql`app.write_audit('signal.actioned', 'signal', ${input.signal}, ${input.note}, ${JSON.stringify({ case: opened })}::jsonb)`));
    return { id: opened };
  },
);

export const readHeld = staffAction(
  { permission: "evidence.read", input: z.object({ message: id, reason }) },
  async ({ viewer, input }) => {
    const [row] = await asStaff(viewer.userId, (tx) =>
      rowsOf<{ conversation_id: string; body_cipher: string | null }>(tx, sql`app.read_held_message(${input.message}::uuid, ${input.reason})`),
    );
    if (!row) throw new DomainError("not_found");
    return { text: unsealOrNull(row.body_cipher, "message", row.conversation_id) ?? "" };
  },
);

export const settleHeld = staffAction(
  { permission: "cases.manage", input: z.object({ message: id, decision: z.enum(["deliver", "withhold"]), reason }) },
  async ({ viewer, input }) => {
    const { conversation, to } = await asStaff(viewer.userId, async (tx) => {
      const held = await tx.selectFrom("messages").select("conversation_id").where("id", "=", input.message).executeTakeFirst();
      const recipient = await call<string | null>(tx, sql`app.release_message(${input.message}::uuid, ${input.decision === "deliver"}, ${input.reason})`);
      return { conversation: held?.conversation_id, to: recipient };
    });
    if (to && conversation) {
      publish({ topic: conversationTopic(conversation), event: "message", payload: { id: input.message } });
      publish({ topic: userTopic(to), event: "notification", payload: {} });
      await emailNotice(to, "new_message", { path: `/messages/${conversation}` });
    }
    return null;
  },
);

// Support ----------------------------------------------------------------------------------------------

export const replyToTicket = staffAction(
  { permission: "support.reply", input: z.object({ ticket: id, body: z.string({ error: "required" }).trim().min(2, "too_short").max(4000, "too_long"), resolve: yes }) },
  async ({ viewer, input }) => {
    const member = await asStaff(viewer.userId, (tx) => call<string | null>(tx, sql`app.reply_to_ticket(${input.ticket}::uuid, ${input.body}, ${input.resolve})`));
    if (member) {
      await tell(member, "support_reply", { path: `/support/${input.ticket}` });
      return null;
    }
    // Somebody without an account: the reply itself goes to the address they wrote from.
    await asSystem(async (tx) => {
      const ticket = await tx.selectFrom("support_tickets").select(["reference", "contact_cipher", "locale"]).where("id", "=", input.ticket).executeTakeFirstOrThrow();
      const to = unsealOrNull(ticket.contact_cipher, "note", "contact");
      if (!to) return;
      await queueEmail(tx, {
        template: "contact_reply",
        userId: null,
        to,
        locale: isLocale(ticket.locale) ? ticket.locale : defaultLocale,
        data: { reply: input.body, reference: ticket.reference, path: "/contact" },
      });
    });
    return null;
  },
);

// Business ---------------------------------------------------------------------------------------------

export const decideRefund = staffAction(
  { permission: "billing.refund", input: z.object({ refund: id, decision: z.enum(["approve", "decline"]), note: reason }) },
  async ({ viewer, input }) => {
    await asStaff(viewer.userId, (tx) => call(tx, sql`app.decide_refund(${input.refund}::uuid, ${input.decision === "approve"}, ${input.note})`));
    await settleRefund(input.refund);
    return null;
  },
);

const amount = z.preprocess((value) => (typeof value === "string" ? value.replace(/[£€\s,]/g, "") : value), z.coerce.number("invalid").min(1, "invalid").max(9999, "invalid"));

export const setPrice = staffAction(
  { permission: "pricing.manage", input: z.object({ plan: z.enum(plans), interval: z.enum(["month", "year"]), currency: z.enum(["GBP", "EUR"]), amount, reason }) },
  async ({ viewer, input }) => {
    await asStaff(viewer.userId, (tx) =>
      call(tx, sql`app.set_price(${input.plan}, ${input.interval}::app.billing_interval, ${input.currency}, ${Math.round(input.amount * 100)}, ${input.reason})`),
    );
    return null;
  },
);

const blank = (value: unknown) => (value === "" ? undefined : value);
export const savePromotion = staffAction(
  {
    permission: "pricing.manage",
    input: z.object({
      code: z.string({ error: "required" }).trim().toUpperCase().regex(/^[A-Z0-9]{4,20}$/, "invalid"),
      percent: z.coerce.number("invalid").int("invalid").min(5, "invalid").max(90, "invalid"),
      periods: z.coerce.number("invalid").int("invalid").min(1, "invalid").max(12, "invalid"),
      plan: z.preprocess(blank, z.enum(["premium", "elite"]).optional()),
      interval: z.preprocess(blank, z.enum(["month", "year"]).optional()),
      ends: z.preprocess(blank, z.iso.date("date").optional()),
      most: z.preprocess(blank, z.coerce.number("invalid").int("invalid").min(1, "invalid").optional()),
      active: yes,
    }),
  },
  async ({ viewer, input }) => {
    await asStaff(viewer.userId, (tx) =>
      call(tx, sql`app.save_promotion(${input.code}, ${input.percent}::smallint, ${input.periods}::smallint, ${input.plan ?? null},
        ${input.interval ?? null}::app.billing_interval, ${input.ends ? `${input.ends}T23:59:59Z` : null}::timestamptz, ${input.most ?? null}::integer, ${input.active})`),
    );
    return null;
  },
);

// Running it -------------------------------------------------------------------------------------------

export const setRetention = staffAction(
  { permission: "retention.manage", input: z.object({ key: z.string().regex(/^[a-z_]{3,40}$/), days: z.coerce.number("invalid").int("invalid").min(1, "invalid").max(3650, "invalid"), reason }) },
  async ({ viewer, input }) => {
    await asStaff(viewer.userId, (tx) => call(tx, sql`app.set_retention(${input.key}, ${input.days}, ${input.reason})`));
    return null;
  },
);

/** Counts what tonight's run would delete, and deletes nothing. */
export const previewRetention = staffAction({ permission: "retention.manage", input: z.object({}) }, async () =>
  asSystem((tx) => call<Record<string, number>>(tx, sql`app.run_retention(true)`)),
);

export const setStaff = staffAction(
  {
    permission: "staff.manage",
    input: z.object({
      member: id.optional(),
      email: z.preprocess(blank, z.email("email").optional()),
      name: z.string({ error: "required" }).trim().min(2, "too_short").max(60, "too_long"),
      role: z.enum(staffRoleValues, "choose_one"),
      active: yes,
      reason,
    }).refine(({ member, email }) => member ?? email, { path: ["email"], message: "email" }),
  },
  async ({ viewer, input }) => {
    await asStaff(viewer.userId, async (tx) => {
      const user = input.member ?? (await call<string | null>(tx, sql`app.find_account(${input.email!})`));
      if (!user) throw new z.ZodError([{ code: "custom", path: ["email"], message: "no_account", input: input.email }]);
      await call(tx, sql`app.set_staff(${user}::uuid, ${input.role}::app.staff_role, ${input.name}, ${input.active}, ${input.reason})`);
    });
    return null;
  },
);

export const verifyAudit = staffAction({ permission: "audit.read", input: z.object({}) }, async ({ viewer }) => {
  const [row] = await asStaff(viewer.userId, (tx) => rowsOf<{ checked: number; first_broken: number | null }>(tx, sql`app.verify_audit_chain()`));
  return { checked: Number(row?.checked ?? 0), broken: row?.first_broken ? Number(row.first_broken) : null };
});

export const runJobNow = staffAction(
  { permission: "system.read", input: z.object({ job: z.string().refine(isJobName) }) },
  async ({ input }): Promise<JobResult> => runJob(input.job as Parameters<typeof runJob>[0]),
);

/** Kept with the figures: what was spent on finding members, by month and channel. */
export const setSpend = staffAction(
  {
    permission: "pricing.manage",
    input: z.object({ month: z.string().regex(/^\d{4}-\d{2}$/, "date"), channel: z.string({ error: "required" }).trim().min(2, "too_short").max(40, "too_long"), amount: z.preprocess((value) => (typeof value === "string" ? value.replace(/[£\s,]/g, "") : value), z.coerce.number("invalid").min(0, "invalid").max(10_000_000, "invalid")), note: optionalText(300) }),
  },
  async ({ viewer, input }) => {
    if (isDemo()) throw new DomainError("provider_unavailable");
    const month = `${input.month}-01`;
    await asSystem(async (tx) => {
      await tx
        .insertInto("marketing_spend")
        .values({ month, channel: input.channel.toLowerCase(), amount_minor: Math.round(input.amount * 100) })
        .onConflict((conflict) => conflict.columns(["month", "channel"]).doUpdateSet({ amount_minor: Math.round(input.amount * 100) }))
        .execute();
      await call(tx, sql`app.capture_month(${month}::date)`);
    });
    await asStaff(viewer.userId, (tx) => call(tx, sql`app.write_audit('spend.saved', 'month', ${input.month}, ${input.note}, ${JSON.stringify({ channel: input.channel, amount: input.amount })}::jsonb)`));
    return null;
  },
);
