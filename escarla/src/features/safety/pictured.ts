import { z } from "zod";
import { ticked } from "@/features/profile/schema";
import type { ReportCategory } from "@/lib/vocabulary";

/**
 * An intimate picture has to be gone within 48 hours once the person in it asks, or somebody acting
 * for them, and says so in good faith (Online Safety Act 2023, sections 10(3A) and 20A). Wherever a
 * report is made, these are the two questions that settle whether that applies.
 */
export const picturedAnswers = ["self", "represented", "no"] as const;
export type Pictured = (typeof picturedAnswers)[number];

/** The most the law allows. Ours, which can be shorter, is the setting `removal_hours`. */
export const legalRemovalHours = 48;

export const picturedFields = {
  pictured: z.enum(picturedAnswers, "choose_one").optional(),
  truth: ticked,
};
type Answers = { pictured?: Pictured | undefined; truth: boolean };

export function checkPictured(category: ReportCategory | null | undefined, { pictured, truth }: Answers, context: z.RefinementCtx): void {
  if (category !== "intimate_image_abuse") return;
  if (!pictured) context.addIssue({ code: "custom", path: ["pictured"], message: "choose_one" });
  else if (pictured !== "no" && !truth) context.addIssue({ code: "custom", path: ["truth"], message: "accept" });
}

/** Who asks for the picture to go, or nobody when the report is about something else. */
export const askedBy = (category: ReportCategory | null, { pictured }: Answers): "self" | "represented" | null =>
  category === "intimate_image_abuse" && pictured && pictured !== "no" ? pictured : null;
