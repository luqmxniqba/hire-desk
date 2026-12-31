import { randomUUID } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BillingInterval } from "@/lib/vocabulary";
import { catalogue, soldIn } from "@/server/billing/catalogue";
import { cancelMembership, cancelWithRefund, getQuote, keepMembership, myMembership, renewDue, requestRefund, sendReminders, settleRefund, subscribe } from "@/server/billing/service";
import { asMember, asStaff, asSystem, call, sql } from "@/server/db";
import { colleague, newMember, refusal } from "../support/people";

// A payment provider that writes down what it was asked to do, and can be told to decline.
const till = vi.hoisted(() => ({ charges: [] as { key: string; amount: number }[], refunds: [] as { payment: string; amount: number }[], declines: false, takes: 0 }));
vi.mock("@/server/billing/provider", () => ({
  paymentProvider: () => ({
    name: "simulated",
    simulated: true,
    charge: async ({ key, amountMinor }: { key: string; amountMinor: number }) => {
      if (till.declines) return { paid: false, reference: `declined_${key}` };
      till.charges.push({ key, amount: amountMinor });
      return { paid: true, reference: `test_${key}` };
    },
    refund: async ({ paymentReference, amountMinor }: { paymentReference: string; amountMinor: number }) => {
      till.refunds.push({ payment: paymentReference, amount: amountMinor });
      await pause(till.takes);
    },
  }),
}));

const day = 864e5;
type Plan = "premium" | "elite";
type Extra = { immediate?: boolean; code?: string; agreed?: number; id?: string; now?: Date };

let ada: { userId: string; currency: string; locale: "en" };
beforeEach(async () => {
  Object.assign(till, { charges: [], refunds: [], declines: false, takes: 0 });
  // Renewals run for everybody at once, so nobody else has a membership here.
  await asSystem(async (tx) => {
    await tx.deleteFrom("payments").execute();
    await tx.deleteFrom("subscriptions").execute();
  });
  ada = { userId: await newMember(), currency: "GBP", locale: "en" };
});

async function order(plan: Plan, interval: BillingInterval = "month", { immediate = true, code, agreed, id = randomUUID(), now = new Date() }: Extra = {}) {
  const quote = await getQuote(ada, { plan, interval, code }, now);
  await subscribe(ada, { id, plan, interval, code, immediate, agreed: agreed ?? quote.first }, now);
  return quote;
}
const mine = () => myMembership(ada.userId);
const plan = () => asSystem((tx) => call<string>(tx, sql`app.plan_of(${ada.userId}::uuid)`));
const payments = () =>
  asMember(ada.userId, (tx) => tx.selectFrom("payments").select(["id", "amount_minor", "refunded_minor", "status", "plan_slug", "period_start"]).orderBy("period_start").orderBy("created_at").execute());
const letters = async () => (await asSystem((tx) => tx.selectFrom("email_outbox").select("template").where("user_id", "=", ada.userId).orderBy("created_at").execute())).map((row) => row.template);
const after = (date: Date, days = 0) => new Date(date.getTime() + days * day + 60_000);
/** Moves a contract and its payments into the past, as if that much time had gone by. */
const pass = (days: number) =>
  asSystem(async (tx) => {
    const by = sql`make_interval(days => ${days}::integer)`;
    await sql`update app.subscriptions set started_at = started_at - ${by}, current_period_start = current_period_start - ${by},
      current_period_end = current_period_end - ${by}, cooling_off_ends_at = cooling_off_ends_at - ${by},
      renewal_cooling_off_ends_at = renewal_cooling_off_ends_at - ${by}, next_reminder_at = next_reminder_at - ${by} where user_id = ${ada.userId}::uuid`.execute(tx);
    await sql`update app.payments set period_start = period_start - ${by}, period_end = period_end - ${by}, created_at = created_at - ${by} where user_id = ${ada.userId}::uuid`.execute(tx);
  });

it("a currency is offered only once every paid membership has a price in it", async () => {
  expect(soldIn(await catalogue())).toEqual(["GBP", "EUR"]);
  await asSystem((tx) => tx.updateTable("plan_prices").set({ active: false }).where("currency", "=", "EUR").where("plan_slug", "=", "elite").where("billing_interval", "=", "year").execute());
  expect(soldIn(await catalogue())).toEqual(["GBP"]);
});

describe("starting a membership", () => {
  it("charges what was shown, starts at once and says so in writing", async () => {
    const quote = await order("premium");
    expect(quote).toMatchObject({ kind: "new", first: 3999, renewal: 3999, credit: 0, coolingOffDays: 14 });
    expect(till.charges).toEqual([expect.objectContaining({ amount: 3999 })]);
    expect(await plan()).toBe("premium");
    expect(await payments()).toMatchObject([{ amount_minor: 3999, status: "succeeded", plan_slug: "premium" }]);
    expect(await letters()).toEqual(["membership_started"]);
  });

  it("stops if the amount agreed is no longer the amount due", async () => {
    expect(await refusal(order("premium", "month", { agreed: 1999 }))).toBe("price_changed");
    expect(till.charges).toEqual([]);
    expect(await mine()).toBeNull();
  });

  it("is one order however many times it is sent", async () => {
    const id = randomUUID();
    await order("premium", "month", { id });
    await subscribe(ada, { id, plan: "premium", interval: "month", immediate: true, agreed: 3999 });
    expect(till.charges).toHaveLength(1);
    const results = await Promise.all([refusal(order("premium")), refusal(order("premium"))]);
    expect(results).toEqual(["already_subscribed", "already_subscribed"]);
    expect(till.charges).toHaveLength(1);
  });

  it("records nothing when the payment is declined", async () => {
    till.declines = true;
    expect(await refusal(order("elite"))).toBe("payment_declined");
    expect(await mine()).toBeNull();
    expect(await payments()).toEqual([]);
    expect(await plan()).toBe("standard");
  });

  it("gives the money back if it was taken and could not be recorded", async () => {
    const id = randomUUID();
    const other = await newMember();
    await subscribe({ userId: other, currency: "GBP", locale: "en" }, { id, plan: "premium", interval: "month", immediate: true, agreed: 3999 });
    await expect(order("premium", "month", { id })).rejects.toThrow();
    expect(till.charges).toHaveLength(2);
    expect(till.refunds).toEqual([{ payment: `test_${id}`, amount: 3999 }]);
    expect(await mine()).toBeNull();
  });

  it("is priced in the member’s own currency", async () => {
    ada = { ...ada, currency: "EUR" };
    expect(await order("elite")).toMatchObject({ currency: "EUR", first: 9199 });
  });

  it("can wait until the fourteen days are over, and costs nothing until then", async () => {
    const quote = await order("premium", "month", { immediate: false });
    expect(till.charges).toEqual([]);
    expect(await plan()).toBe("standard");
    expect((await mine())!).toMatchObject({ pending: true, startedAt: quote.waitsUntil });
    expect(await renewDue(after(new Date(), 10))).toMatchObject({ renewed: 0 });
    expect((await renewDue(after(quote.waitsUntil))).renewed).toBe(1);
    expect(till.charges.map((charge) => charge.amount)).toEqual([3999]);
    await pass(16);
    expect(await plan()).toBe("premium");
    // They had their fourteen days before it began, so they are not offered them again.
    expect((await mine())!.coolingOffUntil).toBeNull();
    expect(await letters()).toEqual(["membership_started", "membership_started"]);
  });

  it("can be called off while it is waiting, for nothing", async () => {
    const quote = await order("premium", "month", { immediate: false });
    expect(await cancelMembership(ada)).toEqual({ until: null });
    await renewDue(after(quote.waitsUntil));
    expect(till.charges).toEqual([]);
    expect(await mine()).toBeNull();
  });
});

describe("changing", () => {
  it("up starts at once, and what was not used is returned", async () => {
    await order("premium");
    await pass(10);
    const quote = await order("elite");
    expect(quote).toMatchObject({ kind: "now", replaces: "premium", first: 7999 });
    expect(quote.credit).toBeGreaterThan(2400);
    expect(quote.credit).toBeLessThan(2800);
    expect(till.refunds.map((refund) => refund.amount)).toEqual([quote.credit]);
    expect(await plan()).toBe("elite");
    expect(await payments()).toMatchObject([{ status: "partially_refunded", refunded_minor: quote.credit }, { status: "succeeded", amount_minor: 7999 }]);
  });

  it("up can wait for what has been paid for to run out", async () => {
    await order("premium");
    await order("elite", "month", { immediate: false });
    expect(till.charges).toHaveLength(1);
    expect(await mine()).toMatchObject({ plan: "premium", next: { plan: "elite", amount: 7999 }, nextAmount: 7999 });
  });

  it("down waits for the end of the period, then has fourteen days to be undone in full", async () => {
    await order("elite");
    const quote = await order("premium");
    expect(quote.kind).toBe("later");
    expect(await plan()).toBe("elite");
    await pass(32);
    expect((await renewDue()).renewed).toBe(1);
    expect(till.charges.map((charge) => charge.amount)).toEqual([7999, 3999]);
    expect(await plan()).toBe("premium");
    const { returned } = await cancelWithRefund(ada);
    expect(returned).toBe(3999);
    expect(await plan()).toBe("standard");
  });

  it("from yearly to monthly waits, and from monthly to yearly does not", async () => {
    await order("premium", "year");
    expect((await getQuote(ada, { plan: "premium", interval: "month" })).kind).toBe("later");
    await cancelWithRefund(ada);
    await order("premium", "month");
    expect((await getQuote(ada, { plan: "premium", interval: "year" })).kind).toBe("now");
  });

  it("to what they already have is refused, and so is a code for joining", async () => {
    await order("premium");
    expect(await refusal(getQuote(ada, { plan: "premium", interval: "month" }))).toBe("already_subscribed");
    expect(await refusal(getQuote(ada, { plan: "elite", interval: "month", code: "WELCOME25" }))).toBe("promotion_invalid");
  });
});

describe("leaving", () => {
  it("stops the next payment and keeps what has been paid for", async () => {
    await order("premium");
    const { until } = await cancelMembership(ada);
    expect(until).toEqual((await mine())!.periodEnd);
    expect(await plan()).toBe("premium");
    expect(await letters()).toEqual(["membership_started", "membership_cancelled"]);
    await pass(32);
    expect(await renewDue()).toEqual({ renewed: 0, failed: 0, ended: 1 });
    expect(till.charges).toHaveLength(1);
    expect(await plan()).toBe("standard");
  });

  it("can be undone until it takes effect", async () => {
    await order("premium");
    await cancelMembership(ada);
    await keepMembership(ada);
    expect(await mine()).toMatchObject({ status: "active", next: null });
    await cancelMembership(ada);
    await pass(32);
    expect(await refusal(keepMembership(ada))).toBe("not_found");
  });

  it("within fourteen days returns everything but the days used, straight away", async () => {
    await order("premium");
    await pass(5);
    const { returned } = await cancelWithRefund(ada);
    // Six days have begun of a month that has thirty or thirty-one.
    expect(returned).toBeGreaterThanOrEqual(3999 - Math.floor((3999 * 6) / 28));
    expect(returned).toBeLessThan(3999);
    expect(till.refunds.map((refund) => refund.amount)).toEqual([returned]);
    expect(await plan()).toBe("standard");
    const [request] = await asMember(ada.userId, (tx) => tx.selectFrom("refund_requests").select(["kind", "status"]).execute());
    expect(request).toEqual({ kind: "cooling_off", status: "paid" });
  });

  it("after fourteen days is an ordinary cancellation", async () => {
    await order("premium");
    await pass(16);
    expect(await refusal(cancelWithRefund(ada))).toBe("cooling_off_over");
  });
});

describe("renewing", () => {
  it("charges the price that was agreed, whatever the price is now", async () => {
    await order("premium");
    const set = (amount: number) => asStaff(colleague.finance, (tx) => call(tx, sql`app.set_price('premium', 'month', 'GBP', ${amount}, 'Testing a new price')`));
    await set(4999);
    await pass(32);
    await renewDue();
    expect(till.charges.map((charge) => charge.amount)).toEqual([3999, 3999]);
    expect((await getQuote({ ...ada, userId: await newMember() }, { plan: "premium", interval: "month" })).first).toBe(4999);
    await set(3999);
  });

  it("happens once however often the job runs", async () => {
    await order("premium");
    await pass(32);
    await Promise.all([renewDue(), renewDue()]);
    await renewDue();
    expect(till.charges).toHaveLength(2);
  });

  it("for another year gives fourteen days to think again", async () => {
    await order("premium", "year");
    await pass(367);
    await renewDue();
    expect((await mine())!.coolingOffUntil).not.toBeNull();
    expect((await letters()).at(-1)).toBe("membership_renewed");
  });

  it("keeps an introductory price for as long as was promised, then charges the full one", async () => {
    const quote = await order("premium", "month", { code: "welcome25" });
    expect(quote).toMatchObject({ first: 2999, renewal: 2999, price: 3999 });
    for (let month = 0; month < 4; month += 1) {
      await pass(32);
      await renewDue();
    }
    expect(till.charges.map((charge) => charge.amount)).toEqual([2999, 2999, 2999, 3999, 3999]);
  });

  it("tries a failed payment again on days 3, 7 and 14, and only then ends", async () => {
    await order("premium");
    const { periodEnd } = (await mine())!;
    till.declines = true;
    const outcome = async (days: number) => {
      const { renewed, failed, ended } = await renewDue(after(periodEnd, days));
      return renewed ? "renewed" : failed ? "failed" : ended ? "ended" : "waits";
    };
    expect(await outcome(0)).toBe("failed");
    expect(await outcome(1)).toBe("waits");
    expect(await outcome(3)).toBe("failed");
    expect(await outcome(5)).toBe("waits");
    expect(await outcome(7)).toBe("failed");
    expect(await outcome(14)).toBe("failed");
    expect(await outcome(14.5)).toBe("ended");
    expect(till.charges).toHaveLength(1);
    // One letter about the problem, not four.
    expect(await letters()).toEqual(["membership_started", "membership_renewed", "membership_cancelled"]);
  });

  it("carries on as before when a later attempt succeeds, and nobody loses access meanwhile", async () => {
    await order("premium");
    await pass(32);
    till.declines = true;
    expect((await renewDue()).failed).toBe(1);
    expect(await plan()).toBe("premium");
    till.declines = false;
    expect((await renewDue(after(new Date(), 3))).renewed).toBe(1);
    expect((await mine())!.status).toBe("active");
  });
});

describe("offers", () => {
  it("are for people joining, while they last", async () => {
    const choose = (code: string) => refusal(getQuote(ada, { plan: "premium", interval: "month", code }));
    expect(await choose("WELCOME25")).toBe("allowed");
    expect(await choose("FOUNDING")).toBe("promotion_invalid");
    expect(await choose("NOTACODE")).toBe("promotion_invalid");
    const save = (active: boolean, max: number | null, ends: Date | null) =>
      asStaff(colleague.finance, (tx) => call(tx, sql`app.save_promotion('SPRING', 10::smallint, 1::smallint, 'premium', 'month', ${ends}::timestamptz, ${max}::integer, ${active})`));
    await save(true, 1, new Date(Date.now() + day));
    expect(await choose("SPRING")).toBe("allowed");
    expect(await refusal(getQuote(ada, { plan: "elite", interval: "month", code: "SPRING" }))).toBe("promotion_invalid");
    await order("premium", "month", { code: "SPRING" });
    const eve = { userId: await newMember(), currency: "GBP", locale: "en" as const };
    expect(await refusal(getQuote(eve, { plan: "premium", interval: "month", code: "SPRING" }))).toBe("promotion_invalid");
    await save(true, 5, new Date(Date.now() - day));
    expect(await refusal(getQuote(eve, { plan: "premium", interval: "month", code: "SPRING" }))).toBe("promotion_invalid");
    await cancelWithRefund(ada);
    expect(await choose("WELCOME25")).toBe("promotion_invalid");
  });
});

describe("reminders", () => {
  it("go out three weeks before another year is charged", async () => {
    await order("premium", "year");
    const { periodEnd } = (await mine())!;
    await sendReminders(after(periodEnd, -23));
    expect(await letters()).toEqual(["membership_started"]);
    await sendReminders(after(periodEnd, -21));
    await sendReminders(after(periodEnd, -20));
    expect(await letters()).toEqual(["membership_started", "membership_reminder"]);
  });

  it("go out to monthly members at least once in six months, and before a first price ends", async () => {
    await order("premium", "month", { code: "WELCOME25" });
    const { fullPriceFrom } = (await mine())!;
    expect(fullPriceFrom).not.toBeNull();
    const [row] = await asSystem((tx) => tx.selectFrom("subscriptions").select(["next_reminder_at"]).where("user_id", "=", ada.userId).execute());
    expect(Math.round((fullPriceFrom!.getTime() - new Date(row!.next_reminder_at!).getTime()) / day)).toBe(7);
  });

  it("are not sent to somebody who has already cancelled", async () => {
    await order("premium", "year");
    const { periodEnd } = (await mine())!;
    await cancelMembership(ada);
    await sendReminders(after(periodEnd, -10));
    expect(await letters()).toEqual(["membership_started", "membership_cancelled"]);
  });
});

describe("asking for money back", () => {
  const ask = async (kind: "billing_error" | "goodwill" = "goodwill") => {
    const [payment] = await payments();
    await requestRefund(ada, { payment: payment!.id, kind, reason: "I was charged for a month I did not use." });
    return asSystem(async (tx) => (await tx.selectFrom("refund_requests").select("id").where("payment_id", "=", payment!.id).where("status", "=", "submitted").executeTakeFirstOrThrow()).id);
  };
  const answer = (who: string, id: string, approve: boolean) => asStaff(who, (tx) => call(tx, sql`app.decide_refund(${id}::uuid, ${approve}, 'Decided after reading it.')`));

  it("waits for one person’s answer, and is paid once", async () => {
    await order("premium");
    const id = await ask();
    expect(await refusal(ask())).toBe("refund_waiting");
    expect(await refusal(answer(colleague.support, id, true))).toBe("not_permitted");
    await answer(colleague.finance, id, true);
    await settleRefund(id);
    await settleRefund(id);
    expect(till.refunds.map((refund) => refund.amount)).toEqual([3999]);
    expect(await payments()).toMatchObject([{ status: "refunded", refunded_minor: 3999 }]);
    expect(await refusal(ask())).toBe("not_found");
  });

  it("declined moves no money and is explained", async () => {
    await order("premium");
    const id = await ask("billing_error");
    await answer(colleague.finance, id, false);
    await settleRefund(id);
    expect(till.refunds).toEqual([]);
    const [seen] = await asMember(ada.userId, (tx) => tx.selectFrom("refund_requests").select(["status", "decision_note"]).execute());
    expect(seen).toEqual({ status: "declined", decision_note: "Decided after reading it." });
  });

  it("while most of it is on its way back is for what is left", async () => {
    await order("premium");
    till.takes = 250;
    const [payment] = await payments();
    const changed = cancelWithRefund(ada);
    await vi.waitFor(() => expect(till.refunds).toHaveLength(1));
    const [{ returned }] = await Promise.all([changed, requestRefund(ada, { payment: payment!.id, kind: "goodwill", reason: "I was charged for a month I did not use." })]);
    const open = await asSystem((tx) => tx.selectFrom("refund_requests").select("amount_minor").where("payment_id", "=", payment!.id).where("status", "=", "submitted").execute());
    expect(open).toEqual([{ amount_minor: 3999 - returned }]);
  });

  it("is only ever for one’s own payment, and a legal right cannot be declined", async () => {
    await order("premium");
    const [payment] = await payments();
    const eve = { userId: await newMember(), locale: "en" as const };
    expect(await refusal(requestRefund(eve, { payment: payment!.id, kind: "goodwill", reason: "Not mine at all" }))).toBe("not_found");
    const id = await asSystem(async (tx) =>
      (await tx.insertInto("refund_requests").values({ user_id: ada.userId, payment_id: payment!.id, kind: "cooling_off", amount_minor: 3999 }).returning("id").executeTakeFirstOrThrow()).id);
    expect(await refusal(answer(colleague.finance, id, false))).toBe("cooling_off_is_a_right");
  });
});

it("recurring revenue counts what each member agreed to pay, a year spread over twelve months", async () => {
  const revenue = () => asStaff(colleague.finance, (tx) => call<number>(tx, sql`app.current_mrr_minor()`)).then(Number);
  const before = await revenue();
  expect(before).toBe(0);
  await order("premium", "month", { code: "WELCOME25" });
  expect(await revenue()).toBe(2999);
  ada = { ...ada, userId: await newMember() };
  await order("elite", "year");
  expect(await revenue()).toBe(2999 + 6400);
  // One that has been agreed but hasn't begun brings nothing in yet.
  ada = { ...ada, userId: await newMember() };
  await order("elite", "month", { immediate: false });
  expect(await revenue()).toBe(2999 + 6400);
  // Euros are not pounds: they count at the rate that was set for them.
  await asSystem((tx) => tx.updateTable("settings").set({ value: JSON.stringify({ EUR: 0.5 }) }).where("key", "=", "exchange_rates").execute());
  ada = { ...ada, userId: await newMember(), currency: "EUR" };
  await order("premium", "month");
  expect(await revenue()).toBe(2999 + 6400 + Math.round(4599 / 2));
});

it("nothing here can move money from one member to another", async () => {
  const service = await import("@/server/billing/service");
  expect(Object.keys(service).sort()).toEqual([
    "cancelMembership", "cancelWithRefund", "coolingOffRefund", "getQuote", "keepMembership", "myMembership", "reduced", "renewDue", "requestRefund", "sendReminders",
    "settleRefund", "subscribe",
  ]);
});
