import { useLocale, useTranslations } from "next-intl";

/**
 * The name of a language in the reader's own language. Works in server and client components.
 * Browsers know nearly all of them; the messages fill in the rest, such as British Sign Language.
 */
export function useLanguageName(): (code: string) => string {
  const locale = useLocale();
  const t = useTranslations("vocabulary.languageName");
  const names = new Intl.DisplayNames([locale], { type: "language" });
  return (code) => {
    const key = code as "bfi";
    const name = t.has(key) ? t(key) : (names.of(code) ?? code);
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
  };
}
