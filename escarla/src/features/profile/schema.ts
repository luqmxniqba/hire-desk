import { z } from "zod";
import {
  audiences,
  audienceFields,
  genders,
  intentions,
  interests,
  lifestyleOptions,
  limits,
  locationPrecisions,
  paces,
  prompts,
  spokenLanguages,
  tones,
  type Prompt,
} from "@/lib/vocabulary";
import { assessProfileText } from "@/server/safety/assess";

/** Text other members will read. Contact details and commercial language stop here, with a reason. */
export const words = (maximum: number, minimum = 0) =>
  z
    .string()
    .trim()
    .max(maximum, "too_long")
    .superRefine((text, context) => {
      if (minimum && text.length > 0 && text.length < minimum) context.addIssue({ code: "custom", message: "too_short" });
      const problem = text ? assessProfileText(text) : null;
      if (problem) context.addIssue({ code: "custom", message: problem });
    });

const list = <T extends string>(values: readonly [T, ...T[]] | readonly T[], maximum: number, minimum = 0) =>
  z
    .preprocess(
      (value) => (value === undefined ? [] : Array.isArray(value) ? value : [value]),
      z.array(z.enum(values as [T, ...T[]], "invalid")),
    )
    .refine((chosen) => chosen.length >= minimum, "choose_one")
    .refine((chosen) => chosen.length <= maximum, "too_many")
    .transform((chosen) => [...new Set(chosen)]);

const whole = (minimum: number, maximum: number, message: string) =>
  z.coerce.number({ error: message }).int(message).min(minimum, message).max(maximum, message);

/** Unticked boxes are absent from a form, so absence means "no". */
export const ticked = z.preprocess((value) => value === "on" || value === true || value === "true", z.boolean());

export const aboutInput = z
  .object({
    display_name: words(limits.displayName.max, limits.displayName.min).refine(
      (name) => name.length >= limits.displayName.min && /^[\p{L}\p{M}][\p{L}\p{M}'’. -]*$/u.test(name),
      "name",
    ),
    pronouns: words(24).default(""),
    birth_day: whole(1, 31, "date").optional(),
    birth_month: whole(1, 12, "date").optional(),
    birth_year: whole(1900, new Date().getFullYear(), "date").optional(),
  })
  .transform(({ birth_day, birth_month, birth_year, ...rest }, context) => {
    if (birth_day === undefined && birth_month === undefined && birth_year === undefined) return { ...rest, birth_date: null };
    const date = new Date(Date.UTC(birth_year ?? 0, (birth_month ?? 1) - 1, birth_day ?? 1));
    const real =
      date.getUTCFullYear() === birth_year && date.getUTCMonth() + 1 === birth_month && date.getUTCDate() === birth_day;
    if (!real) {
      context.addIssue({ code: "custom", path: ["birth_date"], message: "date" });
      return z.NEVER;
    }
    return { ...rest, birth_date: date.toISOString().slice(0, 10) };
  });

export const identityInput = z
  .object({
    gender: z.enum(genders, "choose_one"),
    gender_detail: words(40).default(""),
    seeking: list(genders, 4, 1),
    age_min: whole(18, 99, "invalid"),
    age_max: whole(18, 99, "invalid"),
  })
  .refine(({ age_min, age_max }) => age_min <= age_max, { path: ["age_min"], message: "age_order" });

export const intentionsInput = z.object({
  intentions: list(intentions, limits.intentions, 1),
  pace: z.preprocess((value) => value || null, z.enum(paces, "invalid").nullable()),
});

export const placeInput = z.object({
  area_id: z.string({ error: "choose_one" }).regex(/^[a-z_]{2,40}$/, "choose_one"),
  distance_miles: z.preprocess((value) => (value === "" || value === undefined ? null : value), whole(5, 1000, "invalid").nullable()),
  languages: list(spokenLanguages, limits.languages, 1),
});

const oneOf = <T extends string>(values: readonly T[]) =>
  z.preprocess((value) => value || undefined, z.enum(values as unknown as [T, ...T[]], "invalid").optional());

const lifestyleShape = {
  travel: oneOf(lifestyleOptions.travel),
  rhythm: oneOf(lifestyleOptions.rhythm),
  drinks: oneOf(lifestyleOptions.drinks),
  smokes: oneOf(lifestyleOptions.smokes),
  family: oneOf(lifestyleOptions.family),
};

export const interestsInput = z.object({
  interests: list(interests, limits.interests, 3),
  ...lifestyleShape,
});

type AnswerName = `answer_${Prompt}`;
const answers = Object.fromEntries(prompts.map((prompt) => [`answer_${prompt}`, words(limits.prompt, 2).default("")])) as Record<
  AnswerName,
  z.ZodDefault<z.ZodString>
>;

export const wordsInput = z
  .object({
    headline: words(limits.headline).default(""),
    occupation: words(limits.occupation).default(""),
    introduction: words(limits.introduction).default(""),
    prompt: list(prompts, prompts.length),
    ...answers,
  })
  .transform((input) => ({
    headline: input.headline.replace(/\s+/g, " "),
    occupation: input.occupation,
    introduction: input.introduction,
    // In the order chosen. A prompt without an answer is simply left out.
    prompts: input.prompt.map((prompt) => ({ prompt, answer: input[`answer_${prompt}`] })).filter(({ answer }) => answer !== ""),
  }));

export const visibilityInput = z.object(
  Object.fromEntries(audienceFields.map((field) => [field, z.enum(audiences, "invalid")])) as Record<
    (typeof audienceFields)[number],
    z.ZodEnum<{ [K in (typeof audiences)[number]]: K }>
  >,
);

export const toneInput = z.object({ tone: z.enum(tones, "invalid") });

export const privacyInput = z.object({
  discoverable: ticked,
  location_precision: z.enum(locationPrecisions, "invalid"),
  show_distance: ticked,
  show_recently_active: ticked,
  discreet: ticked,
  email_matches: ticked,
  email_messages: ticked,
});
