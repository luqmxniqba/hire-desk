import { useLocale, useTranslations } from "next-intl";

/**
 * The name of a language in the reader's own language. Browsers and Node know nearly all of them;
 * the messages fill in the rest, such as British Sign Language.
 */
export function languageNamer(locale: string, ours: (code: string) => string | null): (code: string) => string {
  const names = new Intl.DisplayNames([locale], { type: "language" });
  return (code) => {
    const name = ours(code) ?? names.of(code) ?? code;
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
  };
}

/** For components. Async pages call languageNamer() with their own translations. */
export function useLanguageName(): (code: string) => string {
  const t = useTranslations("vocabulary.languageName");
  return languageNamer(useLocale(), (code) => (t.has(code as "bfi") ? t(code as "bfi") : null));
}
