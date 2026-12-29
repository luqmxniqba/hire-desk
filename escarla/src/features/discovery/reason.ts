import { useLocale, useTranslations } from "next-intl";
import { useFormat } from "@/i18n/format";
import type { Reason } from "@/lib/compatibility";
import type { Intention, Interest, LifestyleKey, Pace } from "@/lib/vocabulary";

/** Puts a reason two people might get on into a sentence. Works on the server and in the browser. */
export function useReason(): (reason: Reason, most?: number) => string {
  const t = useTranslations("profile.view.reasons");
  const v = useTranslations("vocabulary");
  const locale = useLocale();
  const format = useFormat();
  const languages = new Intl.DisplayNames([locale], { type: "language" });

  // Labels are written to stand alone, with a capital. Inside a sentence they lose it.
  const name = (kind: Reason["kind"], value: string): string => {
    const inline = (label: string) => label.toLocaleLowerCase(locale);
    switch (kind) {
      case "interests": return inline(v(`interest.${value as Interest}`));
      case "intentions": return inline(v(`intention.${value as Intention}`));
      case "pace": return inline(v(`pace.${value as Pace}`));
      case "lifestyle": return inline(v(`lifestyle.${value.split(".")[0] as LifestyleKey}`));
      case "languages": return v.has(`languageName.${value as "bfi"}`) ? v(`languageName.${value as "bfi"}`) : (languages.of(value) ?? value);
      case "place": return "";
    }
  };
  return (reason, most = 3) => {
    const values = reason.values.slice(0, most).map((value) => name(reason.kind, value));
    return t(reason.kind, { values: format.list(values, { type: "conjunction" }), count: values.length });
  };
}

const order: Reason["kind"][] = ["intentions", "place", "pace", "interests", "languages", "lifestyle"];

/** The one worth saying when there is room for one: shared interests first, because they start conversations. */
export function bestReason(reasons: Reason[]): Reason | null {
  const interests = reasons.find((reason) => reason.kind === "interests");
  if (interests && interests.values.length >= 2) return interests;
  return order.map((kind) => reasons.find((reason) => reason.kind === kind)).find(Boolean) ?? null;
}
