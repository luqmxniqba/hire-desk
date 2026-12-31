import "server-only";
import type { PhotoView } from "@/components/ui/member-photo";
import {
  asPhotoRefusal, type Audience, type AudienceField, type Gender, type Intention, type Interest, type Lifestyle, type LocationPrecision,
  type Pace, type PhotoRefusal, type Prompt, type SpokenLanguage, type Tone,
} from "@/lib/vocabulary";
import { asMember } from "@/server/db";

export type OwnPhoto = PhotoView & {
  audience: Audience;
  status: "pending" | "approved" | "rejected";
  why: PhotoRefusal | null;
  width: number;
  height: number;
};

/** Everything a member has told us about themselves, for the forms that edit it. */
export type Draft = {
  displayName: string;
  pronouns: string;
  birthDate: string | null;
  birthDateLocked: boolean;
  gender: Gender | null;
  genderDetail: string;
  areaId: string | null;
  headline: string;
  introduction: string;
  occupation: string;
  intentions: Intention[];
  pace: Pace | null;
  interests: Interest[];
  languages: SpokenLanguage[];
  lifestyle: Lifestyle;
  audience: Partial<Record<AudienceField, Audience>>;
  tone: Tone;
  prompts: { prompt: Prompt; answer: string }[];
  seeking: Gender[];
  ageMin: number;
  ageMax: number;
  distance: number | null;
  photos: OwnPhoto[];
  privacy: {
    discoverable: boolean;
    incognito: boolean;
    locationPrecision: LocationPrecision;
    showDistance: boolean;
    showRecentlyActive: boolean;
  };
  discreet: boolean;
  emailMatches: boolean;
  emailMessages: boolean;
  consents: Set<string>;
};

export async function readDraft(userId: string): Promise<Draft> {
  return asMember(userId, async (tx) => {
    const profile = await tx.selectFrom("profiles").selectAll().where("user_id", "=", userId).executeTakeFirst();
    const facts = await tx.selectFrom("member_private").selectAll().where("user_id", "=", userId).executeTakeFirst();
    const wishes = await tx.selectFrom("dating_preferences").selectAll().where("user_id", "=", userId).executeTakeFirst();
    const prompts = await tx
      .selectFrom("profile_prompts")
      .select(["prompt", "answer"])
      .where("user_id", "=", userId)
      .orderBy("position")
      .execute();
    const photos = await tx
      .selectFrom("photos")
      .select(["id", "veil_data", "alt_text", "audience", "status", "rejection_reason", "width", "height"])
      .where("user_id", "=", userId)
      .orderBy("position")
      .orderBy("created_at")
      .execute();
    const privacy = await tx.selectFrom("privacy_settings").selectAll().where("user_id", "=", userId).executeTakeFirstOrThrow();
    const notices = await tx
      .selectFrom("notification_settings")
      .selectAll()
      .where("user_id", "=", userId)
      .executeTakeFirstOrThrow();
    const consents = await tx
      .selectFrom("consents")
      .select(["document", "granted"])
      .distinctOn("document")
      .where("user_id", "=", userId)
      .orderBy("document")
      .orderBy("recorded_at", "desc")
      .orderBy("id", "desc")
      .execute();

    return {
      displayName: profile?.display_name ?? "",
      pronouns: profile?.pronouns ?? "",
      birthDate: facts ? isoDate(facts.birth_date) : null,
      birthDateLocked: Boolean(facts?.birth_date_confirmed_at),
      gender: profile?.gender ?? null,
      genderDetail: profile?.gender_detail ?? "",
      areaId: profile?.area_id ?? null,
      headline: profile?.headline ?? "",
      introduction: profile?.introduction ?? "",
      occupation: profile?.occupation ?? "",
      intentions: (profile?.intentions ?? []) as Intention[],
      pace: (profile?.pace ?? null) as Pace | null,
      interests: (profile?.interests ?? []) as Interest[],
      languages: (profile?.languages ?? []) as SpokenLanguage[],
      lifestyle: (profile?.lifestyle ?? {}) as Lifestyle,
      audience: (profile?.field_audience ?? {}) as Draft["audience"],
      tone: (profile?.tone ?? "ivory") as Tone,
      prompts: prompts as Draft["prompts"],
      seeking: (wishes?.seeking ?? []) as Gender[],
      ageMin: wishes?.age_min ?? 25,
      ageMax: wishes?.age_max ?? 60,
      distance: wishes ? wishes.distance_miles : 50,
      photos: photos.map((photo) => ({
        id: photo.id,
        veil: photo.veil_data,
        alt: photo.alt_text,
        access: "clear",
        audience: photo.audience,
        status: photo.status,
        why: asPhotoRefusal(photo.rejection_reason),
        width: photo.width,
        height: photo.height,
      })),
      privacy: {
        discoverable: privacy.discoverable,
        incognito: privacy.incognito,
        locationPrecision: privacy.location_precision,
        showDistance: privacy.show_distance,
        showRecentlyActive: privacy.show_recently_active,
      },
      discreet: notices.discreet,
      emailMatches: notices.email_matches,
      emailMessages: notices.email_messages,
      consents: new Set(consents.filter((consent) => consent.granted).map((consent) => consent.document)),
    };
  });
}

/** Drivers return dates as Date or text depending on the database behind them. */
export function isoDate(value: unknown): string {
  if (value instanceof Date) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  }
  return String(value).slice(0, 10);
}

/** What makes a profile worth reading. Guides the member; it is never used to rank anyone. */
export const completenessItems = ["photo", "headline", "introduction", "interests", "languages", "prompt", "lifestyle", "verified"] as const;
export type CompletenessItem = (typeof completenessItems)[number];

export function completeness(draft: Draft, verified: boolean) {
  const done: Record<CompletenessItem, boolean> = {
    photo: draft.photos.some((photo) => photo.status !== "rejected"),
    headline: draft.headline !== "",
    introduction: draft.introduction.length >= 80,
    interests: draft.interests.length >= 3,
    languages: draft.languages.length > 0,
    prompt: draft.prompts.length > 0,
    lifestyle: Object.keys(draft.lifestyle).length > 0,
    verified,
  };
  const missing = completenessItems.filter((item) => !done[item]);
  return { done: completenessItems.length - missing.length, total: completenessItems.length, missing };
}
