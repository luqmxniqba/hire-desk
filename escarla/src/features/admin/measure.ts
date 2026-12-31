import { regionalFormat } from "@/i18n/format";
import { formatMoney } from "@/lib/money";

/** How a figure is written. Shared by the charts, which run in the browser, and the figures, which don't. */

export type Measure = "count" | "money" | "percent" | "hours";
export type Series = { name: string; values: (number | null)[] };

const format = regionalFormat("en");

/** Written by hand, because browsers and Node disagree about "£20k" and "£20.0k", and the page has to match. */
function shortPounds(value: number): string {
  const [divisor, unit] = value >= 1e6 ? [1e6, "m"] : value >= 1000 ? [1000, "k"] : [1, ""];
  return `£${Number((value / divisor).toFixed(1))}${unit}`;
}

export function show(value: number | null, measure: Measure, short = false): string {
  if (value === null) return "No figure";
  switch (measure) {
    case "money":
      return short ? shortPounds(value / 100) : formatMoney(Math.round(value), "GBP", "en");
    case "percent":
      return format.number(value, { style: "percent", maximumFractionDigits: short ? 0 : 1 });
    case "hours":
      return `${format.number(value, { maximumFractionDigits: 1 })} h`;
    default:
      return format.number(Math.round(value));
  }
}
