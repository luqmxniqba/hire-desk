import "server-only";
import { cache } from "react";
import { currencies, isCurrency, type Currency } from "@/i18n/config";
import type { BillingInterval, Entitlements, Plan } from "@/lib/vocabulary";
import { asSystem } from "@/server/db";

export type Price = { id: string; amount: number };
export type Offer = {
  slug: Plan;
  entitlements: Entitlements;
  prices: Partial<Record<Currency, Partial<Record<BillingInterval, Price>>>>;
};

/** What is on sale today. Prices are data, changed in Administration, and never written into pages. */
export const catalogue = cache(async (): Promise<Offer[]> => {
  const { plans, prices } = await asSystem(async (tx) => ({
    plans: await tx.selectFrom("plans").select(["slug", "entitlements"]).where("active", "=", true).orderBy("position").execute(),
    prices: await tx
      .selectFrom("plan_prices")
      .select(["id", "plan_slug", "billing_interval", "currency", "amount_minor"])
      .where("active", "=", true)
      .execute(),
  }));
  return plans.map((plan) => {
    const offer: Offer = { slug: plan.slug as Plan, entitlements: plan.entitlements as unknown as Entitlements, prices: {} };
    for (const price of prices) {
      const currency = price.currency.trim();
      if (price.plan_slug !== plan.slug || !isCurrency(currency)) continue;
      (offer.prices[currency] ??= {})[price.billing_interval] = { id: price.id, amount: price.amount_minor };
    }
    return offer;
  });
});

/** The currencies every paid membership has both its prices in. One that is still being priced isn't offered. */
export const soldIn = (offers: Offer[]): Currency[] =>
  currencies.filter((currency) => offers.every(({ slug, prices }) => slug === "standard" || (prices[currency]?.month && prices[currency]?.year)));

/** The yearly saving against twelve monthly payments, rounded down so it is never overstated. */
export function yearlySaving(offer: Offer, currency: Currency): number {
  const month = offer.prices[currency]?.month?.amount;
  const year = offer.prices[currency]?.year?.amount;
  return month && year ? Math.max(0, Math.floor((1 - year / (month * 12)) * 100)) : 0;
}
