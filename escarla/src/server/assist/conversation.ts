import "server-only";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import type { Openers } from "@/features/messages/types";
import { defaultLocale, locales, type Locale } from "@/i18n/config";
import { typeset } from "@/lib/typography";
import { limits, type Interest, type Prompt } from "@/lib/vocabulary";
import { asMember, call, sql } from "@/server/db";
import { DomainError } from "@/server/errors";
import { assessMessage } from "@/server/safety/assess";
import type { Viewer } from "@/server/viewer";
import { ask, assistantConnected } from "./client";
import { requireAssistance, sharesWords, writtenAs } from "./index";

type Shared = {
  display_name: string;
  area_id: string;
  location_precision: string;
  interests: Interest[];
  headline: string;
  introduction: string;
  prompts: { prompt: Prompt; answer: string }[];
};

const openersSchema = z.object({
  openers: z.array(z.string().describe("One opening message, at most 160 characters")).describe("Three openers, each about something different"),
});

/**
 * First lines to start from, drawn only from what each person chose to put on their profile. They
 * fill the box for the member to change; there is no way for one to be sent from here.
 */
export async function openersFor(viewer: Viewer, locale: Locale, conversation: string, round: number): Promise<Openers> {
  await requireAssistance(viewer);
  const { other, them, mine } = await asMember(viewer.userId, async (tx) => ({
    other: await call<string | null>(tx, sql`app.other_member(${conversation}::uuid)`),
    them: await call<Shared | null>(
      tx,
      sql`app.view_profile(app.public_id_of(app.other_member(${conversation}::uuid)))`,
    ),
    mine: await tx.selectFrom("profiles").select(["interests", "area_id"]).where("user_id", "=", viewer.userId).executeTakeFirst(),
  }));
  if (!other || !them) throw new DomainError("conversation_closed");
  const v = await getTranslations({ locale, namespace: "vocabulary" });
  const common = them.interests.filter((interest) => mine?.interests.includes(interest));

  // Somebody who has switched this help off keeps their profile here. The plain ideas below never leave the server.
  const answer = !(await sharesWords(other)) ? null : await ask({
    instructions: [
      "You suggest first messages to someone who has just connected with another adult on a dating site for people who value discretion and good conversation.",
      `Write in ${writtenAs[locale]}. Three openers, each about one specific thing in the material, each ending in a question that is easy and pleasant to answer.`,
      "Sound like a considerate adult: warm, light, brief. Never mention looks, bodies, money, gifts, age, identity checks or the site itself.",
      "Claim nothing about the sender beyond the shared interests listed. No pet names, no emoji, no exclamation marks.",
    ].join("\n"),
    content: [
      `Interests they share: ${common.map((interest) => v(`interest.${interest}`)).join(", ") || "(none)"}`,
      `Their line: ${them.headline || "(none)"}`,
      `Their introduction: ${them.introduction || "(none)"}`,
      ...them.prompts.map(({ prompt, answer: text }) => `${v(`prompt.${prompt}`)}: ${text}`),
    ].join("\n"),
    schema: openersSchema,
  });
  const suggested = (answer?.openers ?? [])
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && line.length <= 240 && assessMessage(line, { exchanged: 0 }).findings.length === 0)
    .slice(0, 3);
  if (suggested.length > 0) return { source: "model", ideas: suggested };

  // Without a model: what they have in common and what the other person wrote, set into plain questions.
  const t = await getTranslations({ locale, namespace: "messages.ideas.templates" });
  const lower = (interest: Interest) => {
    const label = v(`interest.${interest}`);
    return label.charAt(0).toLocaleLowerCase(locale) + label.slice(1);
  };
  const ideas: string[] = [];
  common.forEach((interest, index) => ideas.push(t(index % 2 === 0 ? "interest" : "interestBest", { interest: lower(interest) })));
  for (const { answer: text } of them.prompts) {
    const [sentence = ""] = text.split(/(?<=[.!?…])\s/);
    if (sentence.length >= 12 && sentence.length <= 110) ideas.push(t("answer", { answer: typeset(sentence) }));
  }
  if (mine?.area_id && mine.area_id === them.area_id && them.location_precision === "area") {
    const { placeName } = await import("@/server/areas");
    ideas.push(t("place", { place: await placeName(locale, them.area_id, "area") }));
  }
  // Personal ones take turns with general ones, so "Other ideas" always has something new.
  const general = (["week", "table", "travel", "opinion"] as const).map((key) => t(key));
  const all = [...mix(ideas), ...general];
  const start = (round * 3) % all.length;
  return { source: "rules", ideas: [...all.slice(start), ...all.slice(0, start)].slice(0, 3) };
}

/** Puts the two halves of a list between each other, so three in a row are rarely alike. */
function mix<T>(items: T[]): T[] {
  const half = Math.ceil(items.length / 2);
  return items.slice(0, half).flatMap((item, index) => [item, ...items.slice(half + index, half + index + 1)]);
}

const translationSchema = z.object({ translation: z.string() });

/**
 * Only when asked, only this text, and never on its way out: a translated draft goes back in the box.
 * `by` is whoever wrote it, who may not want their words to go anywhere else.
 */
export async function translate(viewer: Viewer, text: string, direction: { into: Locale; by: string } | { outOf: Locale }): Promise<string> {
  if (!assistantConnected()) throw new DomainError("translation_unavailable");
  await requireAssistance(viewer);
  if ("by" in direction && !(await sharesWords(direction.by))) throw new DomainError("translation_declined");
  if (!text) throw new DomainError("invalid_request");
  let goal: string;
  if ("into" in direction) goal = `Translate into ${writtenAs[direction.into]}.`;
  else {
    // With two languages, "the other one" is enough. A third would mean asking which.
    const own = writtenAs[direction.outOf];
    const other = writtenAs[locales.find((locale) => locale !== direction.outOf) ?? defaultLocale];
    goal = `If the text is in ${own}, translate it into ${other}; otherwise translate it into ${own}.`;
  }
  const answer = await ask({
    instructions: [
      "You translate one private message between two adults who are getting to know each other.",
      goal,
      "Keep the tone, register, line breaks, names and numbers exactly. Translate faithfully even when the text is blunt, and add no notes or explanations.",
    ].join("\n"),
    content: text,
    schema: translationSchema,
  });
  const translation = answer?.translation.trim();
  if (!translation || translation.length > limits.message * 2) throw new DomainError("translation_failed");
  return translation;
}
