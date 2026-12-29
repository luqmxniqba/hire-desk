import type { Interest } from "@/lib/vocabulary";

/** Ideas, never venues. We don't send members to businesses, and nobody pays to be listed. */
export const placeIdeas = {
  gallery: ["contemporary_art", "photography", "antiques"],
  matinee: ["cinema", "theatre"],
  market: ["markets", "cooking", "baking"],
  counter: ["fine_dining", "wine", "cocktails"],
  bookshop: ["literature"],
  garden: ["gardens", "yoga", "slow_travel"],
  concert: ["live_music", "opera", "ballet"],
  coffee: ["coffee"],
  river: ["hiking", "running", "cycling", "sailing", "wild_swimming", "mountains"],
  class: ["cooking", "baking", "pilates", "strength", "tennis"],
  design: ["design", "architecture", "museums", "fashion"],
  jazz: ["jazz", "live_music"],
} as const satisfies Record<string, readonly Interest[]>;

export type PlaceIdea = keyof typeof placeIdeas;
export const isPlaceIdea = (value: unknown): value is PlaceIdea => typeof value === "string" && Object.hasOwn(placeIdeas, value);

/** Ideas that match something shared come first; the rest follow in the order written. */
export function ideasFor(shared: readonly Interest[]): { idea: PlaceIdea; because: Interest | null }[] {
  const all = (Object.keys(placeIdeas) as PlaceIdea[]).map((idea) => ({
    idea,
    because: shared.find((interest) => (placeIdeas[idea] as readonly Interest[]).includes(interest)) ?? null,
  }));
  return [...all.filter((entry) => entry.because), ...all.filter((entry) => !entry.because)];
}
