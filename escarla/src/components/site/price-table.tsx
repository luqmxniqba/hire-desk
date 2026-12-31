"use client";

import { useLocale, useMessages, useTranslations } from "next-intl";
import { useState } from "react";
import { ButtonLink } from "@/components/ui/button";
import type { Currency } from "@/i18n/config";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/money";
import type { BillingInterval, Entitlements, Plan } from "@/lib/vocabulary";

export type PublicOffer = {
  slug: Plan;
  entitlements: Pick<Entitlements, "photo_limit" | "daily_likes" | "daily_introductions">;
  prices: Partial<Record<Currency, Partial<Record<BillingInterval, { amount: number }>>>>;
};

/** Three memberships side by side: what each adds, and exactly what each costs. */
export function PriceTable({
  offers, currencies, saving, signedIn, onSale, detailed = false,
}: {
  offers: PublicOffer[];
  currencies: Currency[];
  saving: Partial<Record<Currency, number>>;
  signedIn: boolean;
  /** Whether anybody can take a payment yet. */
  onSale: boolean;
  /** The membership page lists every feature. The homepage shows the first few. */
  detailed?: boolean;
}) {
  const t = useTranslations("membership");
  const planName = useTranslations("vocabulary.plan");
  const locale = useLocale();
  const copy = useMessages().membership.plans;
  const [interval, setInterval] = useState<BillingInterval>("month");
  const [currency, setCurrency] = useState<Currency>(currencies[0] ?? "GBP");

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-6">
        <fieldset>
          <legend className="sr-only">{t("interval.legend")}</legend>
          <div className="inline-grid grid-cols-[auto_auto] border border-line-strong">
            {(["month", "year"] as const).map((option) => (
              <label
                key={option}
                className="min-w-28 cursor-pointer px-5 py-3 text-center text-[0.9375rem] whitespace-nowrap transition-colors duration-300 has-checked:bg-accent has-checked:text-on-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-(--focus)"
              >
                <input
                  type="radio"
                  name={`billing-interval${detailed ? "-detailed" : ""}`}
                  className="sr-only"
                  checked={interval === option}
                  onChange={() => setInterval(option)}
                />
                {t(`interval.${option}`)}
                {option === "year" && saving[currency] ? (
                  <span className="ms-2 opacity-75">{t("interval.saving", { percent: saving[currency] })}</span>
                ) : null}
              </label>
            ))}
          </div>
        </fieldset>
        {currencies.length > 1 ? (
          <fieldset className="flex gap-5 type-small">
            <legend className="sr-only">{t("currency")}</legend>
            {currencies.map((option) => (
              <label
                key={option}
                className="inline-flex min-h-11 cursor-pointer items-center text-muted underline-offset-4 has-checked:text-ink has-checked:underline has-checked:decoration-ornament has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-(--focus)"
              >
                <input type="radio" name="currency" className="sr-only" checked={currency === option} onChange={() => setCurrency(option)} />
                {option}
              </label>
            ))}
          </fieldset>
        ) : null}
      </div>

      <div className="mt-10 grid border-t border-line lg:mt-14 lg:grid-cols-3">
        {offers.map((offer) => {
          const price = offer.prices[currency]?.[interval]?.amount;
          const features = Object.keys(copy[offer.slug].features).map((key) =>
            t(`plans.${offer.slug}.features.${key}` as "plans.standard.features.profile", {
              photos: offer.entitlements.photo_limit,
              likes: offer.entitlements.daily_likes,
              introductions: offer.entitlements.daily_introductions ?? 0,
            }),
          );
          const perMonth = price === undefined ? undefined : interval === "year" ? Math.round(price / 12) : price;
          return (
            <section
              key={offer.slug}
              // On a tablet the features stand beside the price; on a wide screen each plan is a column.
              className="flex flex-col border-b border-line py-10 last:border-b-0 md:max-lg:grid md:max-lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:max-lg:grid-rows-[repeat(4,auto)_1fr] md:max-lg:gap-x-12 lg:border-b-0 lg:px-10 lg:pt-10 lg:pb-4 lg:not-last:border-e lg:first:ps-0 lg:last:pe-0"
            >
              <h3 className="type-heading">{planName(offer.slug)}</h3>
              <p className="mt-2 max-w-[30ch] text-muted lg:min-h-[3.2em]">{t(`plans.${offer.slug}.line`)}</p>
              <p className="mt-8 flex h-11 items-baseline gap-2.5">
                <span className="figures-tabular font-display text-[2.75rem] leading-none font-light">
                  {perMonth === undefined ? t("free") : formatMoney(perMonth, currency, locale)}
                </span>
                {perMonth === undefined ? null : <span className="text-muted">{t("perMonth")}</span>}
              </p>
              <p className={cn("type-small mt-2 text-muted lg:h-6", price === undefined && "max-lg:hidden")}>
                {price === undefined
                  ? null
                  : interval === "year"
                    ? t("billedYearly", { total: formatMoney(price, currency, locale) })
                    : t("billedMonthly")}
              </p>
              <ul className="mt-8 mb-10 grid gap-3 text-[0.9375rem] md:max-lg:col-start-2 md:max-lg:row-span-5 md:max-lg:row-start-1 md:max-lg:mt-2 md:max-lg:mb-0 md:max-lg:content-start">
                {(detailed ? features : features.slice(0, 5)).map((feature) => (
                  <li key={feature} className="flex gap-3">
                    <span aria-hidden className="mt-[0.72em] h-px w-3.5 shrink-0 bg-ornament" />
                    {feature}
                  </li>
                ))}
              </ul>
              <div className="mt-auto md:max-lg:row-start-5 md:max-lg:pt-10">
                {onSale || offer.slug === "standard" ? (
                  <ButtonLink
                    href={offer.slug === "standard" || !signedIn ? "/join" : `/settings/membership/${offer.slug}`}
                    variant={offer.slug === (onSale ? "premium" : "standard") ? "primary" : "outline"}
                    width="full"
                  >
                    {offer.slug === "standard" ? t("start") : t("choose", { plan: planName(offer.slug) })}
                  </ButtonLink>
                ) : (
                  <p className="border-t border-line pt-4 text-muted">{t("notOnSale")}</p>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
