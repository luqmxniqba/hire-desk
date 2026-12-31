import { createFormatter, useLocale } from "next-intl";
import { homeRegion, localeDetails, regions, type Locale } from "./config";
import { formats } from "./formats";

const made = new Map<Locale, ReturnType<typeof createFormatter>>();

/**
 * Dates and numbers the way the market writes them. The language alone is not enough: "en" would
 * give American dates, so this formats by language and country together ("en-GB", "es-ES").
 */
export function regionalFormat(locale: Locale) {
  let formatter = made.get(locale);
  if (!formatter) {
    formatter = createFormatter({
      // The library's type lists only the interface languages; at run time any language tag is accepted.
      locale: localeDetails[locale].intl as Locale,
      formats,
      timeZone: regions[homeRegion].timeZone,
    });
    made.set(locale, formatter);
  }
  return formatter;
}

/** For components. Async server code calls regionalFormat(await getLocale()). */
export const useFormat = () => regionalFormat(useLocale());
