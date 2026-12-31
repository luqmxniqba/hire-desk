import { defineRouting } from "next-intl/routing";
import { defaultLocale, locales } from "./config";

/** Remembers the language somebody chose, for addresses that do not name one. */
export const localeCookie = { name: "escarla_locale", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" } as const;

export const routing = defineRouting({
  locales,
  defaultLocale,
  localePrefix: "as-needed",
  localeCookie,
});
