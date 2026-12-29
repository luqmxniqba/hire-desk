import "server-only";
import { getTranslations } from "next-intl/server";
import { cache } from "react";
import type { PhotoView } from "@/components/ui/member-photo";
import { regionFor, type Locale } from "@/i18n/config";
import { arrange, compatibility, type CompatibilityProfile } from "@/lib/compatibility";
import type { Interest, Intention, Lifestyle, LocationPrecision, Pace, SpokenLanguage, Tone } from "@/lib/vocabulary";
import { areas, placeName } from "@/server/areas";
import { asMember, rowsOf, sql, type Tx } from "@/server/db";
import type { Viewer } from "@/server/viewer";
import type { Filters } from "./filters";
import type { Person } from "./person";

type Candidate = {
  public_id: string;
  display_name: string;
  age: number;
  area_id: string;
  location_precision: LocationPrecision;
  distance_miles: number | null;
  headline: string;
  occupation: string;
  intentions: string[];
  pace: string | null;
  interests: string[];
  languages: string[];
  lifestyle: Lifestyle;
  tone: Tone;
  recently_active: boolean;
  joined_at: Date | string;
  liked_me: boolean;
  favourite: boolean;
  is_demo: boolean;
  photo_id: string;
  photo_veil: string;
  photo_alt: string;
  photo_access: PhotoView["access"];
};

const month = 30 * 864e5;

/** Distances in the unit the viewer's country uses, in the viewer's language. */
export async function distanceIn(locale: Locale, country: string): Promise<(miles: number) => string> {
  const t = await getTranslations({ locale, namespace: "common.distance" });
  const unit = regionFor(country).distance;
  return (miles) => t(unit, { count: unit === "miles" ? miles : Math.round(miles * 1.609) });
}

/** The viewer's own answers, which everyone else is compared with. */
export async function ownAnswers(tx: Tx, userId: string): Promise<CompatibilityProfile> {
  const own = await tx
    .selectFrom("profiles")
    .select(["intentions", "interests", "languages", "pace", "lifestyle", "area_id"])
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return {
    intentions: own?.intentions ?? [],
    interests: own?.interests ?? [],
    languages: own?.languages ?? [],
    pace: own?.pace ?? null,
    lifestyle: (own?.lifestyle ?? {}) as Lifestyle,
    areaId: own?.area_id ?? "",
  };
}

type Introductions = {
  people: Person[];
  /** Everyone available before today's allowance was applied. */
  waiting: number;
  regions: { key: string; name: string }[];
  /** The viewer's own range and interests, which the filters start from. */
  ages: [number, number];
  interests: Interest[];
};

/**
 * Today's introductions, in order. The database has already removed everyone who should not be
 * here; this ranks the rest by the reasons it can explain, applies the daily allowance, and turns
 * them into something safe to send to a browser.
 */
export const introductions = cache(async (viewer: Viewer, locale: Locale): Promise<Introductions> => {
  const { rows, me, ages, personalised, decided } = await asMember(viewer.userId, async (tx) => {
    const since = new Date(Date.now() - 864e5);
    const [likes, passes] = [
      await tx.selectFrom("likes").select(sql<number>`count(*)::int`.as("count"))
        .where("from_user", "=", viewer.userId).where("created_at", ">", since).executeTakeFirstOrThrow(),
      await tx.selectFrom("passes").select(sql<number>`count(*)::int`.as("count"))
        .where("user_id", "=", viewer.userId).where("created_at", ">", since).executeTakeFirstOrThrow(),
    ];
    return {
      rows: await rowsOf<Candidate>(tx, sql`app.discovery_candidates()`),
      me: await ownAnswers(tx, viewer.userId),
      ages: await tx.selectFrom("dating_preferences").select(["age_min", "age_max"]).where("user_id", "=", viewer.userId).executeTakeFirst(),
      personalised: (
        await tx.selectFrom("privacy_settings").select("personalised_ranking").where("user_id", "=", viewer.userId).executeTakeFirst()
      )?.personalised_ranking ?? true,
      decided: likes.count + passes.count,
    };
  });

  const ranked = arrange(
    rows.map((row) => {
      // A shared city counts only when they show their city; otherwise the reason would give it away.
      const answers = { ...row, areaId: row.location_precision === "area" ? row.area_id : "" };
      const { score, level, reasons } = compatibility(me, answers);
      return { row, score, level, reasons, joinedAt: new Date(row.joined_at) };
    }),
    personalised,
  );
  const allowance = viewer.entitlements.daily_introductions;
  const today = allowance === null ? ranked : ranked.slice(0, Math.max(0, allowance - decided));

  const known = await areas(locale);
  const away = await distanceIn(locale, viewer.country);
  const regions = new Map<string, string>();
  const people = await Promise.all(
    today.map(async ({ row, level, reasons, joinedAt }): Promise<Person & { regionKey: string }> => {
      const area = known.find((candidate) => candidate.id === row.area_id);
      const regionKey = area && row.location_precision !== "country" ? area.regionKey : "";
      if (area && regionKey) regions.set(regionKey, area.region);
      return {
        id: row.public_id,
        name: row.display_name,
        age: row.age,
        place: await placeName(locale, row.area_id, row.location_precision),
        away: row.distance_miles === null ? null : away(row.distance_miles),
        headline: row.headline,
        occupation: row.occupation,
        intentions: row.intentions as Intention[],
        pace: row.pace as Pace | null,
        interests: row.interests as Interest[],
        languages: row.languages as SpokenLanguage[],
        lifestyle: row.lifestyle,
        tone: row.tone,
        photo: { id: row.photo_id, veil: row.photo_veil, alt: row.photo_alt, access: row.photo_access },
        active: row.recently_active,
        isNew: joinedAt.getTime() > Date.now() - month,
        likesMe: row.liked_me,
        saved: row.favourite,
        isDemo: row.is_demo,
        level,
        reasons,
        regionKey,
      };
    }),
  );
  return {
    people,
    waiting: ranked.length,
    ages: [ages?.age_min ?? 18, ages?.age_max ?? 99],
    interests: me.interests as Interest[],
    regions: [...regions].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name, locale)),
  };
});

const overlaps = (wanted: readonly string[], theirs: readonly string[]) =>
  wanted.length === 0 || wanted.some((value) => theirs.includes(value));

export function narrow(people: Person[], filters: Filters): Person[] {
  return people.filter(
    (person) =>
      (filters.from === null || person.age >= filters.from) &&
      (filters.to === null || person.age <= filters.to) &&
      (filters.place === null || (person as Person & { regionKey?: string }).regionKey === filters.place) &&
      overlaps(filters.interests, person.interests) &&
      overlaps(filters.languages, person.languages) &&
      overlaps(filters.intentions, person.intentions) &&
      (filters.pace.length === 0 || (person.pace !== null && filters.pace.includes(person.pace))) &&
      Object.entries(filters.lifestyle).every(([key, value]) => person.lifestyle[key as keyof Lifestyle] === value) &&
      (!filters.fit || person.level === "strong") &&
      (!filters.recent || person.isNew),
  );
}
