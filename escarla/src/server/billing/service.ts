import "server-only";
import type { Currency, Locale } from "@/i18n/config";
import { isLocale, defaultLocale } from "@/i18n/config";
import { regionalFormat } from "@/i18n/format";
import { formatMoney } from "@/lib/money";
import type { BillingInterval } from "@/lib/vocabulary";
import { afterCommit, asMember, asSystem, call, sql, type Tx } from "@/server/db";
import { queueEmail } from "@/server/email";
import type { EmailData } from "@/server/email/templates";
import { DomainError } from "@/server/errors";
import { publish, userTopic } from "@/server/realtime";
import { billingClock } from "./clock";
import { readMembership, reduced, type Membership } from "./membership";
import { paymentProvider, type PaymentProvider } from "./provider";
import { quoteFor, unusedValue, type Choice, type Quote } from "./quote";

/**
 * Starting, changing, renewing and ending memberships. Two rules hold throughout: nobody is ever
 * charged an amount they were not shown, and leaving is never harder than joining.
 *
 * There is deliberately nothing here that could move money from one member to another.
 */

type Payer = { userId: string; currency: string; locale: Locale };

function provider(): PaymentProvider {
  const found = paymentProvider();
  if (!found) throw new DomainError("provider_unavailable");
  return found;
}

/** One change to a person's membership at a time, however many tabs they have open. */
const lock = (tx: Tx, userId: string) => sql`select pg_advisory_xact_lock(hashtextextended('billing:' || ${userId}, 0))`.execute(tx);

const names = { premium: "Premium", elite: "Elite" } as const;

const wording = (locale: Locale, currency: Currency) => ({
  money: (minor: number) => formatMoney(minor, currency, locale),
  date: (at: Date) => regionalFormat(locale).dateTime(at, "day"),
});

const write = (tx: Tx, person: { userId: string; locale: Locale }, template: "membership_started" | "membership_reminder" | "membership_renewed" | "membership_cancelled" | "refund_update", data: EmailData) =>
  queueEmail(tx, { template, userId: person.userId, locale: person.locale, data: { path: "/settings/membership", ...data } });

export async function getQuote(person: Payer, choice: Choice, now = new Date()): Promise<Quote> {
  return asSystem(async (tx) =>
    quoteFor(tx, {
      userId: person.userId,
      currency: person.currency as Currency,
      current: await readMembership(tx, person.userId),
      choice,
      now,
    }),
  );
}

/**
 * The end of the order page. `agreed` is the amount written on the button that was pressed: if a
 * price or an offer has changed since, the order stops and the page is shown again.
 */
export async function subscribe(
  person: Payer,
  order: Choice & { id: string; immediate: boolean; agreed: number },
  now = new Date(),
): Promise<{ startsAt: Date }> {
  const payments = provider();
  return asSystem(async (tx) => {
    await lock(tx, person.userId);
    // The same order sent twice, by a double tap or a retry, is one order.
    const repeat = await tx.selectFrom("subscriptions").select("started_at").where("provider_reference", "=", order.id)
      .where("user_id", "=", person.userId).executeTakeFirst();
    if (repeat) return { startsAt: new Date(repeat.started_at) };

    const current = await readMembership(tx, person.userId);
    const quote = await quoteFor(tx, { userId: person.userId, currency: person.currency as Currency, current, choice: order, now });
    if (quote.first !== order.agreed) throw new DomainError("price_changed");
    const say = wording(person.locale, quote.currency);

    // Somebody who already has a membership keeps it until it runs out, rather than waiting without one.
    if (quote.kind === "later" || (quote.kind === "now" && !order.immediate)) {
      await tx
        .updateTable("subscriptions")
        .set({ next_price_id: quote.priceId, status: "active", cancelled_at: null })
        .where("id", "=", current!.id)
        .execute();
      await write(tx, person, "membership_started", {
        variant: "later", plan: names[quote.plan], renewal: say.money(quote.price), interval: quote.interval, date: say.date(current!.periodEnd),
      });
      return { startsAt: current!.periodEnd };
    }

    const startsAt = order.immediate ? now : quote.waitsUntil;
    const paid = order.immediate
      ? await payments.charge({
          key: order.id, userId: person.userId, amountMinor: quote.first, currency: quote.currency, description: `Escarla ${names[quote.plan]}`,
        })
      : null;
    if (paid && !paid.paid) throw new DomainError("payment_declined");

    try {
      if (current) {
        const unused = quote.kind === "now" ? await unusedValue(tx, current, now) : null;
        if (unused) await giveBack(tx, payments, unused.paymentId, unused.amount, `${order.id}:credit`);
        await tx.updateTable("subscriptions").set({ status: "ended", ended_at: now, next_price_id: null }).where("id", "=", current.id).execute();
      }
      const periodEnd = order.immediate ? quote.renewsAt : startsAt;
      const { promotion } = quote;
      const contract = await tx
        .insertInto("subscriptions")
        .values({
          user_id: person.userId,
          plan_slug: quote.plan,
          price_id: quote.priceId,
          provider: payments.name,
          provider_reference: order.id,
          started_at: startsAt,
          current_period_start: startsAt,
          current_period_end: periodEnd,
          promotion_id: promotion?.id ?? null,
          // Counts the reduced periods still to be charged.
          promotion_periods_left: promotion ? promotion.periods - (order.immediate ? 1 : 0) : 0,
          immediate_access_consent_at: order.immediate ? now : null,
          cooling_off_ends_at: quote.coolingOffUntil,
          next_reminder_at: order.immediate
            ? billingClock.nextReminder({ interval: quote.interval, startedAt: startsAt, periodEnd, fullPriceFrom: quote.fullPriceFrom, after: now })
            : null,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      if (promotion) {
        await tx.updateTable("promotions").set((eb) => ({ redeemed: eb("redeemed", "+", 1) })).where("id", "=", promotion.id).execute();
      }
      if (paid) {
        await tx
          .insertInto("payments")
          .values({
            user_id: person.userId, subscription_id: contract.id, plan_slug: quote.plan, billing_interval: quote.interval,
            currency: quote.currency, amount_minor: quote.first, status: "succeeded", provider: payments.name,
            provider_reference: paid.reference, period_start: startsAt, period_end: periodEnd,
          })
          .execute();
        await write(tx, person, "membership_started", {
          plan: names[quote.plan], amount: say.money(quote.first), renewal: say.money(quote.renewal), interval: quote.interval,
          date: say.date(periodEnd), reconsider: "yes", cooling_off: say.date(quote.coolingOffUntil),
          offer: quote.fullPriceFrom ? "yes" : "no", full_price: say.money(quote.price), full_price_from: say.date(quote.fullPriceFrom ?? periodEnd),
        });
      } else {
        await write(tx, person, "membership_started", {
          variant: "waiting", plan: names[quote.plan], amount: say.money(quote.first), date: say.date(startsAt),
        });
      }
      return { startsAt };
    } catch (error) {
      // The money moved and our record of it did not. Put the money back before anything else.
      if (paid) {
        await payments
          .refund({ key: `${order.id}:undo`, paymentReference: paid.reference, amountMinor: quote.first, currency: quote.currency })
          .catch((problem) => console.error("[billing] a charge could not be undone", paid.reference, problem));
      }
      throw error;
    }
  });
}

/** Returns part or all of a payment, and records that it was. */
async function giveBack(tx: Tx, payments: PaymentProvider, paymentId: string, amount: number, key: string): Promise<void> {
  const payment = await tx.selectFrom("payments").selectAll().where("id", "=", paymentId).forUpdate().executeTakeFirstOrThrow();
  const returned = Math.min(amount, payment.amount_minor - payment.refunded_minor);
  if (returned <= 0) return;
  await payments.refund({ key, paymentReference: payment.provider_reference, amountMinor: returned, currency: payment.currency.trim() as Currency });
  const total = payment.refunded_minor + returned;
  await tx
    .updateTable("payments")
    .set({ refunded_minor: total, status: total >= payment.amount_minor ? "refunded" : "partially_refunded" })
    .where("id", "=", paymentId)
    .execute();
}

const need = (membership: Membership | null): Membership => {
  if (!membership) throw new DomainError("not_found");
  return membership;
};

/** Stops the next payment. What has been paid for stays theirs until it runs out. */
export async function cancelMembership(person: { userId: string; locale: Locale }, now = new Date()): Promise<{ until: Date | null }> {
  return asSystem(async (tx) => {
    await lock(tx, person.userId);
    const current = need(await readMembership(tx, person.userId));
    if (current.status === "cancelling") return { until: current.periodEnd };
    // Nothing paid for is left to use: it ends here, and nothing more is charged.
    const over = current.pending || current.status === "past_due";
    await tx
      .updateTable("subscriptions")
      .set({ status: over ? "ended" : "cancelling", cancelled_at: now, ended_at: over ? now : null, next_price_id: null, next_reminder_at: null })
      .where("id", "=", current.id)
      .execute();
    await write(tx, person, "membership_cancelled", {
      variant: over ? "ended" : undefined, plan: names[current.plan], date: wording(person.locale, current.currency).date(current.periodEnd),
    });
    return { until: over ? null : current.periodEnd };
  });
}

/** Changing their mind about cancelling, or about a move that has not happened yet. */
export async function keepMembership(person: { userId: string }, now = new Date()): Promise<void> {
  await asSystem(async (tx) => {
    await lock(tx, person.userId);
    const current = need(await readMembership(tx, person.userId));
    if (current.periodEnd <= now) throw new DomainError("not_found");
    await tx
      .updateTable("subscriptions")
      .set({
        status: "active", cancelled_at: null, next_price_id: null,
        next_reminder_at: billingClock.nextReminder({
          interval: current.interval, startedAt: current.startedAt, periodEnd: current.periodEnd, fullPriceFrom: current.fullPriceFrom, after: now,
        }),
      })
      .where("id", "=", current.id)
      .execute();
  });
}

export type CoolingOff = { until: Date; paid: number; used: number; returned: number; currency: Currency };

/** What they would get back if they changed their mind today. Null once the fourteen days are over. */
export async function coolingOffRefund(tx: Tx, membership: Membership, now = new Date()): Promise<(CoolingOff & { paymentId: string }) | null> {
  if (membership.pending || !membership.coolingOffUntil || membership.coolingOffUntil <= now) return null;
  const payment = await tx
    .selectFrom("payments")
    .select(["id", "amount_minor", "refunded_minor"])
    .where("subscription_id", "=", membership.id)
    .where("status", "in", ["succeeded", "partially_refunded"])
    .where("period_start", "=", membership.periodStart)
    .executeTakeFirst();
  if (!payment) return null;
  const paid = payment.amount_minor - payment.refunded_minor;
  const total = billingClock.daysIn(membership.periodStart, membership.periodEnd);
  const days = Math.min(total, billingClock.daysUsed(membership.periodStart, now));
  // Days are only charged for when the member asked for the membership to begin before they had decided.
  const used = membership.immediateConsent ? Math.floor((paid * days) / total) : 0;
  return { until: membership.coolingOffUntil, paid, used, returned: paid - used, currency: membership.currency, paymentId: payment.id };
}

/** The right to change their mind: it ends now, and the money goes straight back. No one has to approve it. */
export async function cancelWithRefund(person: { userId: string; locale: Locale }, now = new Date()): Promise<{ returned: number; currency: Currency }> {
  const payments = provider();
  return asSystem(async (tx) => {
    await lock(tx, person.userId);
    const current = need(await readMembership(tx, person.userId));
    const due = await coolingOffRefund(tx, current, now);
    if (!due) throw new DomainError("cooling_off_over");
    await tx
      .updateTable("subscriptions")
      .set({ status: "ended", cancelled_at: now, ended_at: now, next_price_id: null, next_reminder_at: null })
      .where("id", "=", current.id)
      .execute();
    if (due.returned > 0) {
      await giveBack(tx, payments, due.paymentId, due.returned, `${current.id}:cooling-off`);
      // A request already waiting for this payment has been overtaken by the full refund.
      await tx.deleteFrom("refund_requests").where("payment_id", "=", due.paymentId).where("status", "=", "submitted").execute();
      await tx
        .insertInto("refund_requests")
        .values({ user_id: person.userId, payment_id: due.paymentId, kind: "cooling_off", amount_minor: due.returned, status: "paid", decided_at: now })
        .execute();
    }
    await write(tx, person, "membership_cancelled", {
      variant: "refunded", plan: names[current.plan], amount: wording(person.locale, due.currency).money(due.returned),
    });
    return { returned: due.returned, currency: due.currency };
  });
}

/** Any other refund: a person reads it and answers. */
export async function requestRefund(
  person: { userId: string; locale: Locale },
  input: { payment: string; kind: "billing_error" | "goodwill"; reason: string },
): Promise<void> {
  await asSystem(async (tx) => {
    await lock(tx, person.userId);
    const payment = await tx
      .selectFrom("payments")
      .select(["id", "amount_minor", "refunded_minor"])
      .where("id", "=", input.payment)
      .where("user_id", "=", person.userId)
      .where("status", "in", ["succeeded", "partially_refunded"])
      .executeTakeFirst();
    if (!payment || payment.amount_minor <= payment.refunded_minor) throw new DomainError("not_found");
    const request = await tx
      .insertInto("refund_requests")
      .values({
        user_id: person.userId, payment_id: payment.id, kind: input.kind, reason: input.reason,
        amount_minor: payment.amount_minor - payment.refunded_minor,
      })
      .onConflict((conflict) => conflict.column("payment_id").where("status", "in", ["submitted", "approved"]).doNothing())
      .returning("due_at")
      .executeTakeFirst();
    if (!request) throw new DomainError("refund_waiting");
    await write(tx, person, "refund_update", { variant: "received", date: regionalFormat(person.locale).dateTime(new Date(request.due_at), "day") });
  });
}

type RefundRow = { userId: string; paymentId: string; amount: number; currency: Currency; note: string; locale: Locale; status: string };

const readRefund = async (tx: Tx, id: string): Promise<RefundRow | null> => {
  const row = await tx
    .selectFrom("refund_requests as r")
    .innerJoin("payments as p", "p.id", "r.payment_id")
    .innerJoin("accounts as a", "a.id", "r.user_id")
    .select(["r.user_id", "r.payment_id", "r.amount_minor", "r.decision_note", "r.status", "p.currency", "a.locale"])
    .where("r.id", "=", id)
    .forUpdate("r")
    .executeTakeFirst();
  return row
    ? {
        userId: row.user_id, paymentId: row.payment_id, amount: row.amount_minor, currency: row.currency.trim() as Currency,
        note: row.decision_note ?? "", locale: isLocale(row.locale) ? row.locale : defaultLocale, status: row.status,
      }
    : null;
};

/** After a member of staff has decided: pays an approved refund, and tells the member either way. */
export async function settleRefund(id: string): Promise<void> {
  const payments = provider();
  await asSystem(async (tx) => {
    const refund = await readRefund(tx, id);
    if (!refund || (refund.status !== "approved" && refund.status !== "declined")) return;
    if (refund.status === "approved") {
      await giveBack(tx, payments, refund.paymentId, refund.amount, `refund:${id}`);
      await tx.updateTable("refund_requests").set({ status: "paid" }).where("id", "=", id).execute();
    }
    await write(tx, refund, "refund_update", {
      path: refund.status === "declined" ? "/support" : "/settings/membership", variant: refund.status, amount: wording(refund.locale, refund.currency).money(refund.amount), note: refund.note,
    });
    afterCommit(() => publish({ topic: userTopic(refund.userId), event: "notification", payload: {} }));
  });
}

// Scheduled work ------------------------------------------------------------------------------------

/** Days after a payment first fails on which it is tried again. */
const retries = [3, 7, 14];

type Due = { id: string; userId: string; locale: Locale };

const dueRows = (rows: { id: string; user_id: string; locale: string }[]): Due[] =>
  rows.map((row) => ({ id: row.id, userId: row.user_id, locale: isLocale(row.locale) ? row.locale : defaultLocale }));

/** Renews, starts, retries or ends every membership whose period is over. Safe to run as often as you like. */
export async function renewDue(now = new Date(), limit = 200): Promise<{ renewed: number; failed: number; ended: number }> {
  const due = dueRows(
    await asSystem((tx) =>
      tx
        .selectFrom("subscriptions as s")
        .innerJoin("accounts as a", "a.id", "s.user_id")
        .select(["s.id", "s.user_id", "a.locale"])
        .where("s.status", "in", ["active", "past_due", "cancelling"])
        .where("s.current_period_end", "<=", now)
        .orderBy("s.current_period_end")
        .limit(limit)
        .execute(),
    ),
  );
  const count = { renewed: 0, failed: 0, ended: 0 };
  // One at a time, each in its own transaction, so a problem with one never holds up another.
  for (const person of due) {
    try {
      const outcome = await renewOne(person, now);
      if (outcome) count[outcome] += 1;
    } catch (error) {
      console.error("[billing] a renewal could not be completed", person.id, error);
    }
  }
  return count;
}

async function renewOne(person: Due, now: Date): Promise<"renewed" | "failed" | "ended" | null> {
  return asSystem(async (tx) => {
    await lock(tx, person.userId);
    const current = await readMembership(tx, person.userId);
    if (!current || current.id !== person.id || current.periodEnd > now) return null;

    const end = async (variant: "ended") => {
      await tx.updateTable("subscriptions").set({ status: "ended", ended_at: now, next_price_id: null, next_reminder_at: null }).where("id", "=", current.id).execute();
      await write(tx, person, "membership_cancelled", { variant, plan: names[current.plan] });
      return "ended" as const;
    };
    if (current.status === "cancelling") return end("ended");

    const failures = await tx
      .selectFrom("payments")
      .select("id")
      .where("subscription_id", "=", current.id)
      .where("status", "=", "failed")
      .where("period_start", "=", current.periodEnd)
      .execute();
    if (failures.length > 0) {
      const wait = retries[failures.length - 1];
      if (wait === undefined) return end("ended");
      if (now.getTime() < current.periodEnd.getTime() + wait * 86_400_000) return null;
    }

    const payments = provider();
    const first = current.startedAt.getTime() === current.periodEnd.getTime();
    const change = current.next;
    const plan = change ? (change.plan as Membership["plan"]) : current.plan;
    const interval: BillingInterval = change?.interval ?? current.interval;
    const price = change?.amount ?? current.amount;
    const amount = change ? change.amount : current.nextAmount;
    const introductory = !change && current.promotion !== null && current.promotion.periodsLeft > 0;
    const periodStart = current.periodEnd;
    const periodEnd = billingClock.following(current.startedAt, periodStart, interval);
    const say = wording(person.locale, current.currency);

    const { paid, reference } = await payments.charge({
      key: `${current.id}:${periodStart.toISOString()}:${failures.length}`,
      userId: person.userId, amountMinor: amount, currency: current.currency, description: `Escarla ${names[plan]}`,
    });
    await tx
      .insertInto("payments")
      .values({
        user_id: person.userId, subscription_id: current.id, plan_slug: plan, billing_interval: interval, currency: current.currency,
        amount_minor: amount, status: paid ? "succeeded" : "failed", provider: payments.name, provider_reference: reference,
        period_start: periodStart, period_end: periodEnd,
      })
      .execute();
    if (!paid) {
      await tx.updateTable("subscriptions").set({ status: "past_due" }).where("id", "=", current.id).execute();
      if (failures.length === 0) await write(tx, person, "membership_renewed", { variant: "failed", amount: say.money(amount), plan: names[plan] });
      await call(tx, sql`app.notify(${person.userId}::uuid, 'membership', null, null, '{"payment":"failed"}'::jsonb)`);
      return "failed";
    }

    const left = introductory ? current.promotion!.periodsLeft - 1 : 0;
    const coolingOffDays = await call<number>(tx, sql`(app.setting('cooling_off_days'))::integer`);
    // A year is a long time to be committed by a payment nobody noticed, and so is a new plan.
    const reconsider = !first && (interval === "year" || change !== null) ? billingClock.coolingOffEnd(now, coolingOffDays) : null;
    const fullPriceFrom = introductory ? billingClock.advance(periodEnd, interval, left) : null;
    await tx
      .updateTable("subscriptions")
      .set({
        status: "active",
        plan_slug: plan,
        ...(change ? { price_id: sql<string>`next_price_id`, next_price_id: null, immediate_access_consent_at: null } : {}),
        current_period_start: periodStart,
        current_period_end: periodEnd,
        promotion_id: introductory ? current.promotion!.id : null,
        promotion_periods_left: left,
        renewal_cooling_off_ends_at: reconsider,
        next_reminder_at: billingClock.nextReminder({ interval, startedAt: current.startedAt, periodEnd, fullPriceFrom, after: now }),
      })
      .where("id", "=", current.id)
      .execute();
    if (first) {
      await write(tx, person, "membership_started", {
        plan: names[plan], amount: say.money(amount), renewal: say.money(left > 0 ? amount : price), interval, date: say.date(periodEnd),
        reconsider: "no", cooling_off: "", offer: fullPriceFrom ? "yes" : "no", full_price: say.money(price), full_price_from: say.date(fullPriceFrom ?? periodEnd),
      });
    } else {
      await write(tx, person, "membership_renewed", {
        variant: change ? "changed" : reconsider ? "year" : undefined, plan: names[plan], amount: say.money(amount),
        renewal: say.money(left > 0 ? amount : price), date: say.date(periodEnd), cooling_off: reconsider ? say.date(reconsider) : "",
      });
    }
    return "renewed";
  });
}

/** Tells people what is about to be charged, while there is still time to stop it. */
export async function sendReminders(now = new Date(), limit = 500): Promise<number> {
  const due = dueRows(
    await asSystem((tx) =>
      tx
        .selectFrom("subscriptions as s")
        .innerJoin("accounts as a", "a.id", "s.user_id")
        .select(["s.id", "s.user_id", "a.locale"])
        .where("s.status", "=", "active")
        .where("s.next_reminder_at", "<=", now)
        .orderBy("s.next_reminder_at")
        .limit(limit)
        .execute(),
    ),
  );
  let sent = 0;
  for (const person of due) {
    await asSystem(async (tx) => {
      await lock(tx, person.userId);
      const current = await readMembership(tx, person.userId);
      if (!current || current.id !== person.id || current.status !== "active" || current.periodEnd <= now) return;
      const { fullPriceFrom, interval } = current;
      const lead = (interval === "year" ? 22 : 8) * 86_400_000;
      const ending = fullPriceFrom !== null && fullPriceFrom.getTime() - now.getTime() <= lead;
      const say = wording(person.locale, current.currency);
      await write(tx, person, "membership_reminder", {
        variant: ending ? "promotion" : interval, plan: names[current.plan], interval,
        renewal: say.money(ending ? current.amount : current.nextAmount), date: say.date(ending ? fullPriceFrom : current.periodEnd),
      });
      await tx
        .updateTable("subscriptions")
        .set({
          last_reminder_at: now,
          next_reminder_at: billingClock.nextReminder({
            interval, startedAt: current.startedAt, periodEnd: current.periodEnd, fullPriceFrom: ending ? null : fullPriceFrom, after: now,
          }),
        })
        .where("id", "=", current.id)
        .execute();
      sent += 1;
    }).catch((error) => console.error("[billing] a reminder could not be sent", person.id, error));
  }
  return sent;
}

/** The member's own view, read with their own permissions. */
export const myMembership = (userId: string): Promise<Membership | null> => asMember(userId, (tx) => readMembership(tx, userId));

export { reduced };
