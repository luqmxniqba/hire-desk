import "server-only";
import type { Currency } from "@/i18n/config";
import type { BillingInterval, Plan } from "@/lib/vocabulary";
import type { Tx } from "@/server/db";
import type { SubscriptionStatus } from "@/server/db/types.generated";
import { billingClock } from "./clock";

/** A member's current contract, in the terms they agreed to. Null on the free membership. */
export type Membership = {
  id: string;
  plan: Exclude<Plan, "standard">;
  interval: BillingInterval;
  currency: Currency;
  /** The standard price of the contract, before any introductory reduction. */
  amount: number;
  status: Exclude<SubscriptionStatus, "ended">;
  /** Agreed, but waiting for the cooling-off period to pass before it starts. Nothing has been paid. */
  pending: boolean;
  startedAt: Date;
  periodStart: Date;
  periodEnd: Date;
  /** The end of whichever cooling-off period is running, or null once both have passed. */
  coolingOffUntil: Date | null;
  immediateConsent: boolean;
  promotion: { id: string; percentOff: number; periodsLeft: number } | null;
  /** What the next payment will be, taking an introductory price into account. */
  nextAmount: number;
  /** When an introductory price ends, if one is running. */
  fullPriceFrom: Date | null;
  /** What it changes to at the end of the period, if a change is waiting. */
  next: { plan: Plan; interval: BillingInterval; amount: number } | null;
};

/** A price less an introductory percentage, to the nearest penny. */
export const reduced = (price: number, percentOff: number) => Math.round((price * (100 - percentOff)) / 100);

const later = (...dates: (Date | string | null)[]): Date | null => {
  const now = Date.now();
  const running = dates.filter((date) => date !== null).map((date) => new Date(date)).filter((date) => date.getTime() > now);
  return running.sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
};

export async function readMembership(tx: Tx, userId: string): Promise<Membership | null> {
  const row = await tx
    .selectFrom("subscriptions as s")
    .innerJoin("plan_prices as price", "price.id", "s.price_id")
    .leftJoin("plan_prices as following", "following.id", "s.next_price_id")
    .select([
      "s.id", "s.plan_slug", "s.status", "s.started_at", "s.current_period_start", "s.current_period_end",
      "s.cooling_off_ends_at", "s.renewal_cooling_off_ends_at", "s.immediate_access_consent_at", "s.promotion_id",
      "s.promotion_periods_left", "price.billing_interval", "price.currency", "price.amount_minor",
      "following.plan_slug as next_plan", "following.billing_interval as next_interval", "following.amount_minor as next_amount",
    ])
    .where("s.user_id", "=", userId)
    .where("s.status", "in", ["active", "past_due", "cancelling"])
    .executeTakeFirst();
  if (!row) return null;
  const offer = row.promotion_id
    ? await tx.selectFrom("promotions").select("percent_off").where("id", "=", row.promotion_id).executeTakeFirst()
    : undefined;
  const periodStart = new Date(row.current_period_start);
  const periodEnd = new Date(row.current_period_end);
  const left = offer ? row.promotion_periods_left : 0;
  return {
    id: row.id,
    plan: row.plan_slug as Membership["plan"],
    interval: row.billing_interval,
    currency: row.currency.trim() as Currency,
    amount: row.amount_minor,
    status: row.status as Membership["status"],
    pending: periodStart.getTime() > Date.now(),
    startedAt: new Date(row.started_at),
    periodStart,
    periodEnd,
    coolingOffUntil: later(row.cooling_off_ends_at, row.renewal_cooling_off_ends_at),
    immediateConsent: row.immediate_access_consent_at !== null,
    promotion: offer ? { id: row.promotion_id!, percentOff: offer.percent_off, periodsLeft: left } : null,
    nextAmount: row.next_amount ?? (offer && left > 0 ? reduced(row.amount_minor, offer.percent_off) : row.amount_minor),
    fullPriceFrom: offer ? billingClock.advance(periodEnd, row.billing_interval, left) : null,
    next: row.next_plan && row.next_interval && row.next_amount !== null
      ? { plan: row.next_plan as Plan, interval: row.next_interval, amount: row.next_amount }
      : null,
  };
}
