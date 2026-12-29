import type { CompletenessItem } from "./data";

/** The parts a profile is edited in, in the order they matter to a reader. */
export const profileSections = [
  "photographs", "words", "about", "identity", "intentions", "place", "interests", "tone", "visibility",
] as const;
export type ProfileSection = (typeof profileSections)[number];
export const isProfileSection = (value: unknown): value is ProfileSection =>
  (profileSections as readonly unknown[]).includes(value);

/** Where each unfinished item is finished. */
export const whereToFinish: Record<CompletenessItem, string> = {
  photo: "/profile/edit/photographs",
  headline: "/profile/edit/words",
  introduction: "/profile/edit/words",
  prompt: "/profile/edit/words",
  interests: "/profile/edit/interests",
  languages: "/profile/edit/place",
  lifestyle: "/profile/edit/interests",
  verified: "/welcome/verify",
};
