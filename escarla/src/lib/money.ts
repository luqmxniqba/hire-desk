import { localeDetails, type Locale } from "@/i18n/config";

/** Amounts are stored as whole minor units (pence, cents). Round prices drop the decimals. */
export function formatMoney(minor: number, currency: string, locale: Locale): string {
  return new Intl.NumberFormat(localeDetails[locale].intl, {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
  }).format(minor / 100);
}
