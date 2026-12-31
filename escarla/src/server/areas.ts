import "server-only";
import { cache } from "react";
import { isOpen, type Locale } from "@/i18n/config";
import { asSystem } from "@/server/db";

export type Area = {
  id: string;
  name: string;
  region: string;
  /** The same in every language, for addresses and filters. */
  regionKey: string;
  country: string;
};

const all = cache(async () =>
  asSystem((tx) =>
    tx.selectFrom("areas").select(["id", "names", "regions", "country", "position"]).orderBy("position").orderBy("id").execute(),
  ),
);

const pick = (names: unknown, locale: Locale) => {
  const byLocale = names as Record<string, string>;
  return byLocale[locale] ?? byLocale.en ?? "";
};

/** Every place we know, in the reader's language. */
export const areas = cache(async (locale: Locale): Promise<Area[]> =>
  (await all()).map((row) => ({
    id: row.id,
    name: pick(row.names, locale),
    region: pick(row.regions, locale),
    regionKey: pick(row.regions, "en").toLowerCase().replace(/[^a-z]+/g, "-"),
    country: row.country.trim(),
  })),
);

/** Places people may live in to join: only where the market is open. */
export const openAreas = async (locale: Locale, current?: string | null): Promise<Area[]> =>
  (await areas(locale))
    .filter((area) => area.id === current || isOpen(area.country))
    .sort((a, b) => a.region.localeCompare(b.region, locale) || a.name.localeCompare(b.name, locale));

/** As precise as the member allows: a city, a region, or only a country. */
export async function placeName(locale: Locale, areaId: string | null, precision: "area" | "region" | "country"): Promise<string> {
  const area = (await areas(locale)).find((candidate) => candidate.id === areaId);
  if (!area) return "";
  if (precision === "country") return new Intl.DisplayNames([locale], { type: "region" }).of(area.country) ?? area.country;
  return precision === "region" ? area.region : area.name;
}
