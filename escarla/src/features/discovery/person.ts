import type { PhotoView } from "@/components/ui/member-photo";
import type { Compatibility, Reason } from "@/lib/compatibility";
import type { Interest, Intention, Lifestyle, Pace, SpokenLanguage, Tone } from "@/lib/vocabulary";

/**
 * What an introduction shows. Built on the server from what the member allows, so nothing hidden
 * travels to the browser: no internal id, no exact place, no score.
 */
export type Person = {
  id: string;
  name: string;
  age: number;
  place: string;
  /** "About 12 miles away", measured between cities, or null when the member does not show it. */
  away: string | null;
  headline: string;
  occupation: string;
  intentions: Intention[];
  pace: Pace | null;
  interests: Interest[];
  languages: SpokenLanguage[];
  lifestyle: Lifestyle;
  tone: Tone;
  photo: PhotoView | null;
  active: boolean;
  isNew: boolean;
  likesMe: boolean;
  saved: boolean;
  isDemo: boolean;
  level: Compatibility["level"];
  reasons: Reason[];
};

/** The little that dialogs and buttons need to know about someone. */
export type Somebody = Pick<Person, "id" | "name" | "photo">;
