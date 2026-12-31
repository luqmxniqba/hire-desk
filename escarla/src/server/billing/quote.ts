import "server-only";
import type { Currency } from "@/i18n/config";
import type { BillingInterval, Plan } from "@/lib/vocabulary";
import { call, sql, type Tx } from "@/server/db";
import { DomainError } from "@/server/errors";
import { billingClock } from "./clock";
import { reduced, type Membership } from "./membership";

export type PaidPlan = Exclude<Plan, "standard">;
export type Choice = { plan: PaidPlan; interval: BillingInterval; code?: string };

/** Everything somebody has to be told before they agree to pay, worked out once and shown as it is charged. */
export type Quote = Choice & {
  /** A first membership, a change that starts at once, or one that waits for the paid period to end. */
  kind: "new" | "now" | "later";
  currency: Currency;
  priceId: string;
  /** The full price of each period. */
  price: number;
  promotion: { id: string; code: string; percentOff: number; periods: number; price: number } | null;
  /** What the first period costs. */
  first: number;
  /** What goes back to them for the unused part of the membership this replaces. */
  credit: number;
  startsAt: Date;
  renewsAt: Date;
  /** What the first renewal costs, and when an introductory price gives way to the full one. */
  renewal: number;
  fullPriceFrom: Date | null;
  coolingOffDays: number;
  coolingOffUntil: Date;
  /** When it begins for somebody who would rather not start until they can no longer change their mind, or until what they have runs out. */
  waitsUntil: Date;
  /** The membership this one replaces. */
  replaces: PaidPlan | null;
};

const rank = { standard: 0, premium: 1, elite: 2 } as const;

/** Moving up, or from monthly to yearly, starts at once. Anything else waits for the period already paid for. */
function direction(current: Membership | null, choice: Choice): Quote["kind"] {
  if (!current || current.pending || current.status === "past_due") return "new";
  if (current.plan === choice.plan && current.interval === choice.interval) throw new DomainError("already_subscribed");
  const step = rank[choice.plan] - rank[current.plan];
  return step > 0 || (step === 0 && choice.interval === "year") ? "now" : "later";
}

async function findPromotion(tx: Tx, userId: string, choice: Choice, now: Date) {
  const code = choice.code?.trim().toUpperCase();
  if (!code) return null;
  const offer = await tx.selectFrom("promotions").selectAll().where("code", "=", code).where("active", "=", true).executeTakeFirst();
  const usable =
    offer &&
    new Date(offer.starts_at) <= now &&
    (!offer.ends_at || new Date(offer.ends_at) > now) &&
    (offer.max_redemptions === null || offer.redeemed < offer.max_redemptions) &&
    (!offer.plan_slug || offer.plan_slug === choice.plan) &&
    (!offer.billing_interval || offer.billing_interval === choice.interval);
  if (!usable) throw new DomainError("promotion_invalid");
  if (offer.new_members_only) {
    const before = await tx.selectFrom("subscriptions").select("id").where("user_id", "=", userId).executeTakeFirst();
    if (before) throw new DomainError("promotion_invalid");
  }
  return offer;
}

/** The share of the current period that has been paid for and not used, returned when something better replaces it. */
export async function unusedValue(tx: Tx, current: Membership, now: Date): Promise<{ paymentId: string; reference: string; amount: number } | null> {
  const payment = await tx
    .selectFrom("payments")
    .select(["id", "provider_reference", "amount_minor", "refunded_minor"])
    .where("subscription_id", "=", current.id)
    .where("status", "in", ["succeeded", "partially_refunded"])
    .orderBy("period_start", "desc")
    .executeTakeFirst();
  if (!payment) return null;
  const total = billingClock.daysIn(current.periodStart, current.periodEnd);
  const used = Math.min(total, billingClock.daysUsed(current.periodStart, now));
  // Rounded in the member's favour.
  const amount = Math.min(payment.amount_minor - payment.refunded_minor, Math.ceil((payment.amount_minor * (total - used)) / total));
  return amount > 0 ? { paymentId: payment.id, reference: payment.provider_reference, amount } : null;
}

export async function quoteFor(
  tx: Tx,
  input: { userId: string; currency: Currency; current: Membership | null; choice: Choice; now: Date },
): Promise<Quote> {
  const { userId, current, choice, now } = input;
  const kind = direction(current, choice);
  // A contract keeps the currency it began in.
  const currency = kind === "new" ? input.currency : current!.currency;
  const price = await tx
    .selectFrom("plan_prices")
    .select(["id", "amount_minor"])
    .where("plan_slug", "=", choice.plan)
    .where("billing_interval", "=", choice.interval)
    .where("currency", "=", currency)
    .where("active", "=", true)
    .executeTakeFirst();
  if (!price) throw new DomainError("not_found");

  // An offer is for joining. A change of membership is charged at the ordinary price, less what is unused.
  if (kind !== "new" && choice.code) throw new DomainError("promotion_invalid");
  const offer = await findPromotion(tx, userId, choice, now);
  const full = price.amount_minor;
  const promotion = offer
    ? { id: offer.id, code: offer.code, percentOff: offer.percent_off, periods: offer.periods, price: reduced(full, offer.percent_off) }
    : null;
  const coolingOffDays = await call<number>(tx, sql`(app.setting('cooling_off_days'))::integer`);
  const coolingOffUntil = billingClock.coolingOffEnd(now, coolingOffDays);
  const startsAt = kind === "later" ? current!.periodEnd : now;
  return {
    ...choice,
    kind,
    currency,
    priceId: price.id,
    price: full,
    promotion,
    first: promotion?.price ?? full,
    credit: kind === "now" ? ((await unusedValue(tx, current!, now))?.amount ?? 0) : 0,
    startsAt,
    renewsAt: billingClock.advance(startsAt, choice.interval, 1),
    renewal: promotion && promotion.periods > 1 ? promotion.price : full,
    fullPriceFrom: promotion ? billingClock.advance(startsAt, choice.interval, promotion.periods) : null,
    coolingOffDays,
    coolingOffUntil,
    waitsUntil: kind === "new" ? new Date(coolingOffUntil.getTime() + 1000) : current!.periodEnd,
    replaces: kind === "new" ? null : current!.plan,
  };
}
