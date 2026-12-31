import "server-only";
import { cache } from "react";
import type { PhotoView } from "@/components/ui/member-photo";
import type { Locale } from "@/i18n/config";
import { compatibility } from "@/lib/compatibility";
import type { Gender, Intention, Interest, Lifestyle, LocationPrecision, Pace, Prompt, SpokenLanguage, Tone } from "@/lib/vocabulary";
import { placeName } from "@/server/areas";
import { unsealOrNull } from "@/server/crypto";
import { asMember, call, sql } from "@/server/db";
import { noteSubject } from "@/server/notes";
import type { Viewer } from "@/server/viewer";
import { distanceIn, ownAnswers } from "./data";
import type { Person } from "./person";

type Photo = PhotoView & { width: number; height: number; status: "pending" | "approved" | "rejected" };

type ProfileRecord = {
  user_id: string;
  public_id: string;
  display_name: string;
  age: number;
  gender: Gender;
  gender_detail: string;
  pronouns: string;
  area_id: string;
  location_precision: LocationPrecision;
  distance_miles: number | null;
  headline: string;
  introduction: string;
  pace: Pace | null;
  tone: Tone;
  occupation: string;
  intentions: Intention[];
  interests: Interest[];
  languages: SpokenLanguage[];
  lifestyle: Lifestyle;
  verified: boolean;
  recently_active: boolean;
  joined_at: string;
  is_demo: boolean;
  is_self: boolean;
  connected: boolean;
  liked_by_me: boolean;
  likes_me: boolean;
  favourite: boolean;
  conversation_id: string | null;
  prompts: { prompt: Prompt; answer: string }[];
  photos: Photo[];
};

export type Profile = Omit<Person, "isNew"> & {
  pronouns: string;
  genderDetail: string;
  introduction: string;
  verified: boolean;
  joinedAt: Date;
  prompts: { prompt: Prompt; answer: string }[];
  photos: Photo[];
  isSelf: boolean;
  connected: boolean;
  likedByMe: boolean;
  conversation: string | null;
  /** The viewer's own private note, or null where their membership has none. */
  note: string | null;
};

/** One member's profile as this viewer may see it, or null, whatever the reason it is not there. */
export const readProfile = cache(async (viewer: Viewer, locale: Locale, publicId: string): Promise<Profile | null> => {
  if (!/^[a-zA-Z0-9]{6,32}$/.test(publicId)) return null;
  const { record, me, note } = await asMember(viewer.userId, async (tx) => {
    const found = await call<ProfileRecord | null>(tx, sql`app.view_profile(${publicId})`);
    const keepsNotes = viewer.entitlements.private_notes && found?.connected && !found.is_self;
    const written = keepsNotes
      ? await tx.selectFrom("private_notes").select("body_cipher").where("target_id", "=", found.user_id).executeTakeFirst()
      : undefined;
    return {
      record: found,
      me: await ownAnswers(tx, viewer.userId),
      note: !keepsNotes || !found
        ? null
        : (unsealOrNull(written?.body_cipher ?? null, "note", noteSubject(viewer.userId, found.user_id)) ?? ""),
    };
  });
  if (!record) return null;

  const { level, reasons } = compatibility(me, {
    ...record,
    // A shared city counts only when they show their city; otherwise the reason would give it away.
    areaId: record.location_precision === "area" ? record.area_id : "",
  });
  const away = await distanceIn(locale, viewer.country);
  return {
    id: record.public_id,
    name: record.display_name,
    age: record.age,
    place: await placeName(locale, record.area_id, record.location_precision),
    away: record.distance_miles === null || record.is_self ? null : away(record.distance_miles),
    headline: record.headline,
    introduction: record.introduction,
    occupation: record.occupation,
    pronouns: record.pronouns,
    genderDetail: record.gender === "self_described" ? record.gender_detail : "",
    intentions: record.intentions,
    pace: record.pace,
    interests: record.interests,
    languages: record.languages,
    lifestyle: record.lifestyle,
    tone: record.tone,
    photo: record.photos[0] ?? null,
    photos: record.photos,
    prompts: record.prompts,
    verified: record.verified,
    active: record.recently_active,
    joinedAt: new Date(record.joined_at),
    likesMe: record.likes_me,
    likedByMe: record.liked_by_me,
    saved: record.favourite,
    connected: record.connected,
    conversation: record.conversation_id,
    isDemo: record.is_demo,
    isSelf: record.is_self,
    level,
    reasons: record.is_self ? [] : reasons,
    note,
  };
});
