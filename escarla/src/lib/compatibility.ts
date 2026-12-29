import { interestCategories, type Intention, type Interest, type Lifestyle, type Pace } from "./vocabulary";

/**
 * How well two people's own answers line up.
 *
 * Deliberately simple and explainable: it compares what both people chose to say, produces
 * reasons the interface can put into words, and never shows a percentage, because a number would
 * claim a precision nobody has. It uses no protected characteristic, no photograph, no spending
 * and no popularity signal. Members can switch the ordering off in Privacy.
 */

export type CompatibilityProfile = {
  intentions: string[];
  interests: string[];
  languages: string[];
  pace: string | null;
  lifestyle: Lifestyle;
  areaId: string;
};

export type Reason =
  | { kind: "intentions"; values: Intention[] }
  | { kind: "interests"; values: Interest[] }
  | { kind: "pace"; values: [Pace] }
  | { kind: "languages"; values: string[] }
  | { kind: "place"; values: [string] }
  | { kind: "lifestyle"; values: string[] };

export type Compatibility = {
  /** 0 to 1. For ordering only; never displayed. */
  score: number;
  level: "strong" | "promising" | "open";
  reasons: Reason[];
};

const shared = (one: readonly string[], other: readonly string[]) => one.filter((value) => other.includes(value));

/** Intentions that sit comfortably beside each other even when they are not identical. */
const neighbours: Record<string, readonly string[]> = {
  lasting_partnership: ["companionship"],
  companionship: ["lasting_partnership", "shared_adventures", "friendship_first"],
  shared_adventures: ["companionship", "open_to_see"],
  friendship_first: ["companionship", "open_to_see"],
  open_to_see: ["shared_adventures", "friendship_first"],
};

const categoryOf = new Map<string, string>(
  Object.entries(interestCategories).flatMap(([category, slugs]) => slugs.map((slug) => [slug, category] as const)),
);

export function compatibility(me: CompatibilityProfile, them: CompatibilityProfile): Compatibility {
  const reasons: Reason[] = [];

  const sameIntentions = shared(me.intentions, them.intentions) as Intention[];
  let intention = 0;
  if (me.intentions.length === 0 || them.intentions.length === 0) intention = 0.4;
  else if (sameIntentions.length > 0) intention = 1;
  else if (me.intentions.some((value) => them.intentions.some((other) => neighbours[value]?.includes(other)))) {
    intention = 0.55;
  }
  if (sameIntentions.length > 0) reasons.push({ kind: "intentions", values: sameIntentions });

  const sameInterests = shared(me.interests, them.interests) as Interest[];
  const myCategories = new Set(me.interests.map((slug) => categoryOf.get(slug)));
  const nearby = new Set(
    them.interests.map((slug) => categoryOf.get(slug)).filter((category) => category && myCategories.has(category)),
  );
  // The first few things in common matter most; a long list should not drown everything else.
  const interest = Math.min(1, 1 - 0.62 ** sameInterests.length + nearby.size * 0.04);
  if (sameInterests.length > 0) reasons.push({ kind: "interests", values: sameInterests });

  const samePace = me.pace !== null && me.pace === them.pace;
  if (samePace) reasons.push({ kind: "pace", values: [me.pace as Pace] });
  const pace = samePace ? 1 : me.pace && them.pace ? 0.35 : 0.5;

  const sameLanguages = shared(me.languages, them.languages);
  const language = sameLanguages.length >= 2 ? 1 : sameLanguages.length === 1 ? 0.8 : me.languages.length ? 0 : 0.5;
  if (sameLanguages.length >= 2) reasons.push({ kind: "languages", values: sameLanguages });

  const keys = (Object.keys(me.lifestyle) as (keyof Lifestyle)[]).filter((key) => them.lifestyle[key]);
  const sameHabits = keys.filter((key) => me.lifestyle[key] === them.lifestyle[key]);
  const lifestyle = keys.length > 0 ? sameHabits.length / keys.length : 0.5;
  if (sameHabits.length >= 2) {
    reasons.push({ kind: "lifestyle", values: sameHabits.map((key) => `${key}.${me.lifestyle[key]}`) });
  }

  const place = me.areaId === them.areaId;
  if (place) reasons.push({ kind: "place", values: [me.areaId] });

  const score =
    intention * 0.34 + interest * 0.3 + pace * 0.12 + language * 0.08 + lifestyle * 0.1 + (place ? 0.06 : 0);

  const level =
    score >= 0.72 && sameIntentions.length > 0 && sameInterests.length >= 2
      ? "strong"
      : score >= 0.52 && reasons.length >= 2
        ? "promising"
        : "open";

  return { score, level, reasons };
}

/**
 * Orders introductions. With personalisation off this is simply most recently active first. With
 * it on, best fit leads, but every fifth place goes to someone new so that joining late is not a
 * disadvantage, and nobody's list becomes a hall of mirrors.
 */
export function arrange<T extends { joinedAt: Date; score: number }>(people: T[], personalised: boolean): T[] {
  if (!personalised) return people;
  const byFit = [...people].sort((a, b) => b.score - a.score);
  const byArrival = [...people].sort((a, b) => b.joinedAt.getTime() - a.joinedAt.getTime());
  const placed = new Set<T>();
  const result: T[] = [];
  const next = (source: T[]) => source.find((person) => !placed.has(person));
  while (result.length < people.length) {
    const person = next((result.length + 1) % 5 === 0 ? byArrival : byFit);
    if (!person) break;
    placed.add(person);
    result.push(person);
  }
  return result;
}
