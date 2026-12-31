import {
  intentions, interests, lifestyleKeys, lifestyleOptions, paces, spokenLanguages, type Intention, type Interest,
  type Lifestyle, type Pace, type SpokenLanguage,
} from "@/lib/vocabulary";

/**
 * Filters live in the address, so the back button, a refresh and a second tab all agree about
 * what is on screen. They narrow what a member already sees; they never widen it.
 */
export type Filters = {
  from: number | null;
  to: number | null;
  place: string | null;
  interests: Interest[];
  fit: boolean;
  recent: boolean;
  languages: SpokenLanguage[];
  intentions: Intention[];
  pace: Pace[];
  lifestyle: Lifestyle;
};

export type SearchParams = Record<string, string | string[] | undefined>;

const many = <T extends string>(value: string | string[] | undefined, allowed: readonly T[]): T[] =>
  [...new Set([value ?? []].flat())].filter((entry): entry is T => (allowed as readonly string[]).includes(entry));

const age = (value: string | string[] | undefined): number | null => {
  const number = Number([value].flat()[0]);
  return Number.isInteger(number) && number >= 18 && number <= 99 ? number : null;
};

export function readFilters(params: SearchParams, detailed: boolean): Filters {
  const lifestyle: Record<string, string> = {};
  if (detailed) {
    for (const key of lifestyleKeys) {
      const [chosen] = many(params[key], lifestyleOptions[key] as readonly string[]);
      if (chosen) lifestyle[key] = chosen;
    }
  }
  const place = [params.place].flat()[0];
  return {
    from: age(params.from),
    to: age(params.to),
    place: place && /^[a-z-]{2,40}$/.test(place) ? place : null,
    interests: many(params.interest, interests),
    fit: params.fit === "1",
    recent: params.recent === "1",
    languages: detailed ? many(params.speaks, spokenLanguages) : [],
    intentions: detailed ? many(params.for, intentions) : [],
    pace: detailed ? many(params.pace, paces) : [],
    lifestyle: lifestyle as Lifestyle,
  };
}

/** How many separate things are being asked for, for the number on the button. */
export const countFilters = (filters: Filters): number =>
  [
    filters.from !== null || filters.to !== null,
    filters.place !== null,
    filters.interests.length > 0,
    filters.fit,
    filters.recent,
    filters.languages.length > 0,
    filters.intentions.length > 0,
    filters.pace.length > 0,
    Object.keys(filters.lifestyle).length > 0,
  ].filter(Boolean).length;
