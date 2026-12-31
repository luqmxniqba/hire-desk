import "server-only";
import type { Tx } from "@/server/db";
import type { ReportCategory } from "@/server/db/types.generated";
import { keyedHash, seal } from "@/server/crypto";
import { demoId, sequence } from "./ids";
import { cases, signals, staff, tickets } from "./scenes";
import { daysAgo, hoursAgo } from "./seed-members";

const responseHours = { emergency: 1, urgent: 12, routine: 48 } as const;

export async function seedOperations(tx: Tx): Promise<void> {
  await tx
    .insertInto("staff")
    .values(
      staff.map((s) => ({
        user_id: demoId(s.key), role: s.role, display_name: s.name, created_at: daysAgo(400), created_by: demoId("staff-owner"),
      })),
    )
    .execute();
  await seedCases(tx);
  await seedSupport(tx);
  await seedBillingQueue(tx);
  await seedFigures(tx);
  await seedAudit(tx);
}

async function seedCases(tx: Tx) {
  await tx
    .insertInto("moderation_cases")
    .values(
      cases.map((c) => ({
        id: demoId(`case:${c.subject}`),
        subject_id: demoId(c.subject),
        category: c.category,
        priority: c.priority,
        status: c.status,
        assigned_to: c.assignedTo ? demoId(c.assignedTo) : null,
        outcome: c.outcome ?? null,
        opened_at: hoursAgo(c.openedHours),
        first_response_at: c.status === "open" ? null : hoursAgo(c.openedHours - Math.min(2, c.openedHours / 10)),
        due_at: hoursAgo(c.openedHours - responseHours[c.priority]),
        closed_at: c.status === "closed" ? hoursAgo(c.openedHours - 9) : null,
        closed_by: c.status === "closed" && c.assignedTo ? demoId(c.assignedTo) : null,
      })),
    )
    .execute();
  await tx
    .insertInto("reports")
    .values(
      cases.flatMap((c) =>
        c.reports.map((r, index) => {
          const id = demoId(`report:${c.subject}:${index}`);
          return {
            id,
            case_id: demoId(`case:${c.subject}`),
            reporter_id: demoId(r.by),
            subject_id: demoId(c.subject),
            category: r.category,
            details: r.details,
            source: r.source,
            evidence_cipher: r.evidence
              ? seal(
                  JSON.stringify([{ at: hoursAgo(r.hours + 1).toISOString(), from: "them", reported: true, text: r.evidence }]),
                  "evidence",
                  "report",
                )
              : null,
            status: c.status === "closed" ? ("resolved" as const) : c.status === "open" ? ("open" as const) : ("in_review" as const),
            created_at: hoursAgo(r.hours),
            resolved_at: c.status === "closed" ? hoursAgo(c.openedHours - 9) : null,
          };
        }),
      ),
    )
    .execute();
  await tx
    .insertInto("case_events")
    .values(
      cases.flatMap((c) => [
        { case_id: demoId(`case:${c.subject}`), actor_id: null, kind: "opened", body: c.category, created_at: hoursAgo(c.openedHours) },
        ...(c.assignedTo
          ? [{
              case_id: demoId(`case:${c.subject}`),
              actor_id: demoId(c.assignedTo),
              kind: "assigned",
              body: "",
              created_at: hoursAgo(c.openedHours - Math.min(2, c.openedHours / 10)),
            }]
          : []),
        ...(c.notes ?? []).map((note) => ({
          case_id: demoId(`case:${c.subject}`), actor_id: demoId(note.by), kind: "note", body: note.text, created_at: hoursAgo(note.hours),
        })),
        ...(c.outcome
          ? [{
              case_id: demoId(`case:${c.subject}`),
              actor_id: demoId(c.assignedTo!),
              kind: "closed",
              body: c.outcome,
              created_at: hoursAgo(c.openedHours - 9),
            }]
          : []),
      ]),
    )
    .execute();

  const action = (
    name: string, user: string, kind: "suspension" | "ban" | "warning", category: ReportCategory, by: string, hours: number,
    message: string, days: number | null,
  ) => ({
    id: demoId(`action:${name}`),
    user_id: demoId(user),
    case_id: kind === "warning" ? null : demoId(`case:${user}`),
    kind,
    category,
    member_message: message,
    starts_at: hoursAgo(hours),
    ends_at: days ? hoursAgo(hours - days * 24) : null,
    created_by: demoId(by),
    created_at: hoursAgo(hours),
  });
  await tx
    .insertInto("enforcement_actions")
    .values([
      action("vivienne", "vivienne", "suspension", "soliciting_payment", "staff-safety", 113,
        "A message sent from your account asked for payment in return for meeting. Escarla does not allow that in any form.", 30),
      action("grant-warning", "grant", "warning", "harassment", "staff-moderator", 1100,
        "Someone asked you to stop writing to them and you continued. Please respect a no the first time.", null),
      action("grant", "grant", "ban", "harassment", "staff-safety", 691,
        "You sent abusive messages after an earlier warning. Your account has been closed.", null),
    ])
    .execute();
  await tx
    .insertInto("appeals")
    .values([
      {
        id: demoId("appeal:vivienne"),
        user_id: demoId("vivienne"),
        action_id: demoId("action:vivienne"),
        statement:
          "I was joking about dinner being expensive and it has been taken out of context. I’d like somebody to read the whole conversation, not one line of it.",
        created_at: hoursAgo(46),
      },
      {
        id: demoId("appeal:grant"),
        user_id: demoId("grant"),
        action_id: demoId("action:grant"),
        statement: "I disagree with this. She was rude first.",
        status: "upheld" as const,
        created_at: hoursAgo(660),
        decided_at: hoursAgo(600),
        decided_by: demoId("staff-owner"),
        decision_note: "Read in full by a second reviewer. The messages were abusive and followed a warning.",
      },
    ])
    .execute();
  await tx
    .insertInto("denied_identifiers")
    .values({ identifier_hash: keyedHash("grant@demo.escarla.example", "denied:email"), kind: "email", created_at: hoursAgo(691) })
    .execute();
  await tx
    .insertInto("risk_signals")
    .values(
      signals.map((s, index) => ({
        id: demoId(`signal:${index}`),
        user_id: demoId(s.user),
        kind: s.kind,
        score: s.score,
        detail: JSON.stringify(
          Object.fromEntries(Object.entries(s.detail).map(([key, value]) => [key, ["matches", "message"].includes(key) ? demoId(String(value)) : value])),
        ),
        created_at: hoursAgo(s.hours),
      })),
    )
    .execute();
}

async function seedSupport(tx: Tx) {
  await tx
    .insertInto("support_tickets")
    .values(
      tickets.map((t, index) => {
        const answer = t.thread.find((line) => line.from !== "member");
        return {
          id: demoId(`ticket:${index}`),
          user_id: demoId(t.by),
          topic: t.topic,
          subject: t.subject,
          status: t.status,
          priority: t.topic === "safety" ? ("urgent" as const) : ("routine" as const),
          assigned_to: answer ? demoId(answer.from) : null,
          created_at: hoursAgo(t.hours),
          updated_at: hoursAgo(t.thread.at(-1)!.hours),
          first_response_at: answer ? hoursAgo(answer.hours) : null,
          resolved_at: t.status === "resolved" ? hoursAgo(t.thread.at(-1)!.hours - 1) : null,
        };
      }),
    )
    .execute();
  await tx
    .insertInto("support_messages")
    .values(
      tickets.flatMap((t, index) =>
        t.thread.map((line) => ({
          ticket_id: demoId(`ticket:${index}`),
          author_kind: line.from === "member" ? ("member" as const) : ("staff" as const),
          author_id: demoId(line.from === "member" ? t.by : line.from),
          body: line.text,
          created_at: hoursAgo(line.hours),
        })),
      ),
    )
    .execute();
}

async function seedBillingQueue(tx: Tx) {
  const latest = (person: string) =>
    tx
      .selectFrom("payments")
      .select(["id", "amount_minor"])
      .where("user_id", "=", demoId(person))
      .orderBy("created_at", "desc")
      .limit(1)
      .executeTakeFirstOrThrow();
  const yearly = await latest("sebastian");
  const monthly = await latest("adaeze");
  await tx
    .insertInto("refund_requests")
    .values([
      {
        user_id: demoId("sebastian"),
        payment_id: yearly.id,
        kind: "goodwill" as const,
        amount_minor: yearly.amount_minor,
        reason: "I meant to choose the monthly membership and didn’t notice until the invoice arrived.",
        created_at: hoursAgo(20),
        due_at: hoursAgo(20 - 14 * 24),
      },
      {
        user_id: demoId("adaeze"),
        payment_id: monthly.id,
        kind: "billing_error" as const,
        amount_minor: monthly.amount_minor,
        reason: "My bank shows this payment twice.",
        created_at: hoursAgo(52),
        due_at: hoursAgo(52 - 14 * 24),
      },
    ])
    .execute();
  await tx
    .insertInto("promotions")
    .values([
      {
        code: "WELCOME25", percent_off: 25, periods: 3, billing_interval: "month" as const, max_redemptions: 500,
        redeemed: 41, starts_at: daysAgo(60), ends_at: daysAgo(-60), created_by: demoId("staff-finance"),
      },
      {
        code: "FOUNDING", percent_off: 20, periods: 1, billing_interval: "year" as const, plan_slug: "elite",
        max_redemptions: 100, redeemed: 100, starts_at: daysAgo(300), ends_at: daysAgo(200), active: false,
        created_by: demoId("staff-finance"),
      },
    ])
    .execute();
}

/**
 * Invented history, so the charts can be judged with something in them. Every row carries
 * is_demo, and the interface says "sample figures" wherever it reads one.
 */
async function seedFigures(tx: Tx) {
  const next = sequence("figures");
  const wobble = (amount: number) => 1 + (next() - 0.5) * amount;
  const days = 180;
  const daily = Array.from({ length: days }, (_, index) => {
    const date = new Date(Date.now() - (days - index) * 864e5);
    const weekend = [0, 6].includes(date.getUTCDay()) ? 1.14 : 1;
    const growth = 1 + (index / days) * 1.35;
    const active = Math.round(620 * growth * weekend * wobble(0.1));
    const started = Math.round(46 * growth * weekend * wobble(0.3));
    const completed = Math.round(started * (0.6 + (index / days) * 0.1) * wobble(0.08));
    const checks = Math.round(completed * 0.9 * wobble(0.06));
    return {
      day: date.toISOString().slice(0, 10),
      daily_active: active,
      monthly_active: Math.round(2150 * growth * wobble(0.015)),
      registrations_started: started,
      registrations_completed: completed,
      verifications_started: checks,
      verifications_passed: Math.round(checks * 0.93 * wobble(0.04)),
      likes: Math.round(active * 3.1 * wobble(0.12)),
      matches: Math.round(active * 0.24 * wobble(0.16)),
      messages: Math.round(active * 8.4 * wobble(0.12)),
      reports: Math.round(active * 0.006 * wobble(0.6)),
      is_demo: true,
    };
  });
  await tx.insertInto("metrics_daily").values(daily).execute();

  const channels = [["search", 0.42], ["press", 0.2], ["social", 0.23], ["partnership", 0.15]] as const;
  const months = 12;
  let members = 210;
  const monthly = [];
  const spending = [];
  for (let index = 0; index < months; index += 1) {
    const now = new Date();
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1) + index, 1)).toISOString().slice(0, 10);
    const joined = Math.round((58 + index * 11) * wobble(0.12));
    const left = Math.round(members * (0.074 - index * 0.0018) * wobble(0.14));
    members = members + joined - left;
    const spend = Math.round((3100 + index * 310) * wobble(0.1)) * 100;
    monthly.push({
      month,
      recurring_revenue_minor: Math.round(members * (4560 + index * 14) * wobble(0.01)),
      paying_members: members,
      new_paying_members: joined,
      churned_members: left,
      onboarded_members: Math.round(joined * 13.4 * wobble(0.1)),
      marketing_spend_minor: spend,
      retained_after_30_days: (0.51 + index * 0.0085) * wobble(0.03),
      cases_opened: Math.round((72 + index * 9) * wobble(0.2)),
      cases_closed: Math.round((68 + index * 9) * wobble(0.2)),
      first_response_minutes: Math.round((412 - index * 21) * wobble(0.16)),
      resolution_minutes: Math.round((2960 - index * 118) * wobble(0.14)),
      first_response_on_time: Math.min(0.99, (0.87 + index * 0.0085) * wobble(0.02)),
      is_demo: true,
    });
    for (const [channel, share] of channels) spending.push({ month, channel, amount_minor: Math.round(spend * share) });
  }
  await tx.insertInto("metrics_monthly").values(monthly).execute();
  await tx.insertInto("marketing_spend").values(spending).execute();
}

async function seedAudit(tx: Tx) {
  const entry = (hours: number, by: string, action: string, type: string, target: string, reason: string | null, metadata: object = {}) => ({
    occurred_at: hoursAgo(hours),
    actor_id: demoId(by),
    actor_kind: "staff" as const,
    action,
    target_type: type,
    target_id: target,
    reason,
    metadata: JSON.stringify(metadata),
  });
  const rows = [
    entry(1100, "staff-moderator", "member.warning", "member", demoId("grant"), "Continued writing after being asked to stop", { category: "harassment" }),
    entry(691, "staff-safety", "member.ban", "member", demoId("grant"), "Abusive messages following an earlier warning", { category: "harassment" }),
    entry(600, "staff-owner", "appeal.upheld", "member", demoId("grant"), "Second reviewer agrees with the decision"),
    entry(290, "staff-finance", "promotion.saved", "promotion", "WELCOME25", null, { percent: 25, periods: 3 }),
    entry(240, "staff-owner", "staff.changed", "staff", demoId("staff-moderator"), "Joined the safety team", { role: "moderator" }),
    entry(121, "staff-moderator", "evidence.opened", "report", demoId("report:vivienne:0"), "Reviewing the reported message"),
    entry(120, "staff-moderator", "case.note", "case", demoId("case:vivienne"), null),
    entry(114, "staff-safety", "evidence.opened", "report", demoId("report:vivienne:0"), "Second reading before a suspension"),
    entry(113, "staff-safety", "member.suspension", "member", demoId("vivienne"), "Offer of paid time confirmed in the reported message", { category: "soliciting_payment", days: 30 }),
    entry(28, "staff-moderator", "case.assign", "case", demoId("case:victor"), null),
    entry(19.2, "staff-moderator", "evidence.opened", "report", demoId("report:victor:0"), "Comparing the two reported scripts"),
    entry(4, "staff-support", "support.replied", "ticket", demoId("ticket:2"), null),
  ];
  // One at a time, because entries are sealed in the order they are written.
  for (const row of rows) await tx.insertInto("audit_log").values(row).execute();
}
