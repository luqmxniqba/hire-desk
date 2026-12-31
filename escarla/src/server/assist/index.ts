import "server-only";
import { z } from "zod";
import type { Locale } from "@/i18n/config";
import { limits } from "@/lib/vocabulary";
import { asSystem } from "@/server/db";
import { DomainError } from "@/server/errors";
import { assessProfileText } from "@/server/safety/assess";
import type { Viewer } from "@/server/viewer";
import { ask } from "./client";
import { profileTips, type Tip } from "./profile-tips";

export const writtenAs: Record<Locale, string> = { en: "British English", es: "Spanish as spoken in Spain, addressing people as tú" };

/**
 * Members can switch every kind of writing help off in Privacy. Then nothing they have written goes to
 * the outside service, whoever asks for the help: the person they are writing to can’t choose that for them.
 */
export async function sharesWords(userId: string): Promise<boolean> {
  const settings = await asSystem((tx) => tx.selectFrom("privacy_settings").select("writing_assistance").where("user_id", "=", userId).executeTakeFirst());
  return settings?.writing_assistance ?? false;
}

export async function requireAssistance(viewer: Viewer): Promise<void> {
  if (!(await sharesWords(viewer.userId))) throw new DomainError("assistance_off");
}

export type ProfileAdvice =
  | { source: "model"; introduction: string; note: string }
  | { source: "rules"; tips: Tip[] };

const profileSchema = z.object({
  introduction: z.string().describe(`The edited introduction, at most ${limits.introduction} characters`),
  note: z.string().describe("One sentence, at most 160 characters, on what was changed and why"),
});

/** Edits a draft introduction. The member sees both versions and decides which to keep. */
export async function adviseOnProfile(locale: Locale, draft: { headline: string; introduction: string }): Promise<ProfileAdvice> {
  const answer = await ask({
    instructions: [
      "You edit introductions for a dating site used by adults who value discretion and plain speaking.",
      `Write in ${writtenAs[locale]}. Keep the writer's voice, order and facts.`,
      "Never add a fact, feeling, job, place or preference that isn't in the draft, and never mention money, income, gifts or appearance.",
      "Cut clichés and lists, prefer one specific detail to three general ones, keep sentences short, and avoid exclamation marks.",
      "If the draft is already good, change very little and say so in the note.",
    ].join("\n"),
    content: `One line: ${draft.headline || "(none)"}\n\nIntroduction:\n${draft.introduction}`,
    schema: profileSchema,
  });
  const usable =
    answer && answer.introduction.trim() !== "" && answer.introduction.length <= limits.introduction && !assessProfileText(answer.introduction);
  if (usable) return { source: "model", introduction: answer.introduction.trim(), note: answer.note.trim() };
  return { source: "rules", tips: profileTips(locale, draft.introduction) };
}
