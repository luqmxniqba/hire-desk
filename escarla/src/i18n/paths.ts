import { defaultLocale, isLocale, type Locale } from "./config";

/** The language an address names. The default one is left out of addresses: /help, /es/help. */
export function localeIn(path: string): Locale | null {
  const [, first] = path.split(/[/?#]/);
  return isLocale(first) ? first : null;
}

/** The same address without its language, which is how the rest of the code thinks of it. */
export function withoutLocale(path: string): string {
  const locale = localeIn(path);
  if (!locale) return path;
  const rest = path.slice(locale.length + 1);
  return rest.startsWith("/") ? rest : `/${rest}`;
}

/** An address that names no language yet, in the given one. */
export function withLocale(path: string, locale: Locale): string {
  if (locale === defaultLocale) return path;
  return `/${locale}${path.replace(/^\/(?=$|[?#])/, "")}`;
}
