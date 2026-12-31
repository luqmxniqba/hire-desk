import type { Locale } from "@/i18n/config";

export type TipKey = "short" | "long" | "generic" | "negative" | "question" | "first" | "good";
export type Tip = { key: TipKey; phrase?: string };

/** Lines that appear in so many profiles they say nothing about anyone. */
const worn: Record<Locale, RegExp> = {
  en: /\b(love to laugh|work hard,? play hard|partner in crime|easy[- ]?going|down to earth|live life to the full(?:est)?|fluent in sarcasm|looking for my other half|love to travel|good vibes|not good at these|just ask|enjoy(?:s)? the finer things)\b/i,
  es: /\b(me encanta re[ií]r(?:me)?|trabajo duro|media naranja|vivir la vida al m[áa]ximo|persona sencilla|amante de los viajes|me encanta viajar|buen rollo|no s[ée] qu[ée] poner|pregunta sin miedo|soy muy normal|las cosas buenas de la vida)\b/i,
};
const refusals: Record<Locale, RegExp> = {
  en: /\b(no (?:time ?wasters|drama|games|players|baggage)|don['’]?t (?:bother|message|waste)|not (?:here|looking) for|swipe left|if you can['’]?t handle)\b/i,
  es: /\b(abstenerse|no (?:busco|quiero|pierdas|me hagas)|sin (?:dramas|juegos|malos rollos)|si no te gusta)\b/i,
};
const firstPerson: Record<Locale, RegExp> = {
  en: /^(i|i['’]m|i['’]ve|my)\b/i,
  es: /^(soy|me|tengo|estoy|mi|mis|yo|trabajo|busco|vivo)\b/i,
};

/** General advice chosen by simple rules, for when no model is connected. At most three things at once. */
export function profileTips(locale: Locale, introduction: string): Tip[] {
  const text = introduction.trim();
  const tips: Tip[] = [];
  const cliche = worn[locale].exec(text)?.[0];
  if (cliche) tips.push({ key: "generic", phrase: cliche });
  if (refusals[locale].test(text)) tips.push({ key: "negative" });
  if (text.length < 160) tips.push({ key: "short" });
  if (text.length > 700) tips.push({ key: "long" });
  const sentences = text.split(/(?<=[.!?…])\s+/).filter(Boolean);
  const personal = sentences.filter((sentence) => firstPerson[locale].test(sentence.replace(/^[«“"'¿¡(]+/, ""))).length;
  if (sentences.length >= 4 && personal / sentences.length > 0.6) tips.push({ key: "first" });
  if (text.length >= 160 && !text.includes("?")) tips.push({ key: "question" });
  return tips.length > 0 ? tips.slice(0, 3) : [{ key: "good" }];
}
