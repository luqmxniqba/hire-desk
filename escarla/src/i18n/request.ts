import { hasLocale, type AbstractIntlMessages } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { homeRegion, localeDetails, regions, type Locale } from "./config";
import { formats } from "./formats";
import { namespaces } from "./namespaces";
import { routing } from "./routing";

export async function loadMessages(locale: Locale): Promise<AbstractIntlMessages> {
  const entries = await Promise.all(
    namespaces.map(async (name) => [name, (await import(`../../messages/${locale}/${name}.json`)).default] as const),
  );
  return Object.fromEntries(entries) as AbstractIntlMessages;
}

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  return {
    locale,
    messages: await loadMessages(locale),
    timeZone: regions[homeRegion].timeZone,
    formats,
    onError(error) {
      if (process.env.NODE_ENV !== "production") throw error;
      console.error("[i18n]", localeDetails[locale].name, error.message);
    },
  };
});
