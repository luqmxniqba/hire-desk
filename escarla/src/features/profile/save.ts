import "server-only";
import { z } from "zod";
import { isOpen, regionFor } from "@/i18n/config";
import { lifestyleKeys } from "@/lib/vocabulary";
import { asMember, asSystem, type Tx } from "@/server/db";
import { DomainError, fromDatabase } from "@/server/errors";
import { raiseSignal } from "@/server/safety/signals";
import type { Viewer } from "@/server/viewer";
import type {
  aboutInput,
  identityInput,
  intentionsInput,
  interestsInput,
  placeInput,
  privacyInput,
  toneInput,
  visibilityInput,
  wordsInput,
} from "./schema";

/**
 * Saving a profile, one part at a time. Onboarding and the profile editor both come through here,
 * each inside the member's own database context.
 */

export async function saveAbout(viewer: Viewer, input: z.output<typeof aboutInput>): Promise<void> {
  try {
    await asMember(viewer.userId, async (tx) => {
      const facts = await tx
        .selectFrom("member_private")
        .select("birth_date_confirmed_at")
        .where("user_id", "=", viewer.userId)
        .executeTakeFirst();
      if (!facts?.birth_date_confirmed_at) {
        if (!input.birth_date) throw new DomainError("invalid_request");
        await tx
          .insertInto("member_private")
          .values({ user_id: viewer.userId, birth_date: input.birth_date })
          .onConflict((conflict) => conflict.column("user_id").doUpdateSet({ birth_date: input.birth_date! }))
          .execute();
      }
      await tx
        .insertInto("profiles")
        .values({ user_id: viewer.userId, display_name: input.display_name, pronouns: input.pronouns || null })
        .onConflict((conflict) =>
          conflict.column("user_id").doUpdateSet({ display_name: input.display_name, pronouns: input.pronouns || null }),
        )
        .execute();
    });
  } catch (error) {
    const refusal = fromDatabase(error);
    if (refusal instanceof DomainError && refusal.key === "underage") {
      // Someone who types a child's age and then tries an adult's is worth a second look.
      await asSystem((tx) =>
        raiseSignal(tx, { userId: viewer.userId, kind: "possible_minor", score: 90, detail: { source: "birth_date" } }),
      );
    }
    throw refusal;
  }
}

export async function saveIdentity(tx: Tx, viewer: Viewer, input: z.output<typeof identityInput>): Promise<void> {
  await tx
    .updateTable("profiles")
    .set({ gender: input.gender, gender_detail: input.gender === "self_described" ? input.gender_detail || null : null })
    .where("user_id", "=", viewer.userId)
    .execute();
  const wishes = { seeking: input.seeking, age_min: input.age_min, age_max: input.age_max };
  await tx
    .insertInto("dating_preferences")
    .values({ user_id: viewer.userId, distance_miles: 50, ...wishes })
    .onConflict((conflict) => conflict.column("user_id").doUpdateSet(wishes))
    .execute();
}

export async function saveIntentions(tx: Tx, viewer: Viewer, input: z.output<typeof intentionsInput>): Promise<void> {
  await tx.updateTable("profiles").set(input).where("user_id", "=", viewer.userId).execute();
}

/** The country follows from the place, and with it the unit for distances and the currency somebody starts with. */
export async function savePlace(tx: Tx, viewer: Viewer, input: z.output<typeof placeInput>): Promise<void> {
  const place = await tx.selectFrom("areas").select("country").where("id", "=", input.area_id).executeTakeFirst();
  const profile = await tx.selectFrom("profiles").select("area_id").where("user_id", "=", viewer.userId).executeTakeFirst();
  if (!place || !(isOpen(place.country) || profile?.area_id === input.area_id)) {
    throw new z.ZodError([{ code: "custom", path: ["area_id"], message: "choose_one", input: input.area_id }]);
  }
  await tx
    .updateTable("accounts")
    .set({ country: place.country, ...(viewer.status === "onboarding" ? { currency: regionFor(place.country).currency } : {}) })
    .where("id", "=", viewer.userId)
    .execute();
  await tx
    .updateTable("profiles")
    .set({ area_id: input.area_id, languages: input.languages })
    .where("user_id", "=", viewer.userId)
    .execute();
  await tx
    .updateTable("dating_preferences")
    .set({ distance_miles: input.distance_miles })
    .where("user_id", "=", viewer.userId)
    .execute();
}

export async function saveInterests(tx: Tx, viewer: Viewer, input: z.output<typeof interestsInput>): Promise<void> {
  const lifestyle = Object.fromEntries(lifestyleKeys.flatMap((key) => (input[key] ? [[key, input[key]]] : [])));
  await tx
    .updateTable("profiles")
    .set({ interests: input.interests, lifestyle: JSON.stringify(lifestyle) })
    .where("user_id", "=", viewer.userId)
    .execute();
}

export async function saveWords(tx: Tx, viewer: Viewer, input: z.output<typeof wordsInput>): Promise<void> {
  await tx
    .updateTable("profiles")
    .set({ headline: input.headline, occupation: input.occupation, introduction: input.introduction })
    .where("user_id", "=", viewer.userId)
    .execute();
  await tx.deleteFrom("profile_prompts").where("user_id", "=", viewer.userId).execute();
  const prompts = input.prompts.slice(0, viewer.entitlements.prompt_limit);
  if (prompts.length > 0) {
    await tx
      .insertInto("profile_prompts")
      .values(prompts.map((entry, position) => ({ user_id: viewer.userId, position, ...entry })))
      .execute();
  }
}

export async function saveVisibility(tx: Tx, viewer: Viewer, input: z.output<typeof visibilityInput>): Promise<void> {
  await tx.updateTable("profiles").set({ field_audience: JSON.stringify(input) }).where("user_id", "=", viewer.userId).execute();
}

export async function saveTone(tx: Tx, viewer: Viewer, input: z.output<typeof toneInput>): Promise<void> {
  if (input.tone !== "ivory" && !viewer.entitlements.profile_tones) throw new DomainError("membership_required");
  await tx.updateTable("profiles").set({ tone: input.tone }).where("user_id", "=", viewer.userId).execute();
}

export async function savePrivacyChoices(tx: Tx, viewer: Viewer, input: z.output<typeof privacyInput>): Promise<void> {
  const { discreet, email_matches, email_messages, ...privacy } = input;
  await tx.updateTable("privacy_settings").set(privacy).where("user_id", "=", viewer.userId).execute();
  await tx
    .updateTable("notification_settings")
    .set({ discreet, email_matches, email_messages })
    .where("user_id", "=", viewer.userId)
    .execute();
}

/** Consent is a record, not a setting: each choice adds a row, and the latest one counts. */
export const consentVersion = "draft-1";
export async function recordConsent(
  tx: Tx,
  userId: string,
  choices: Partial<Record<"terms" | "privacy" | "community" | "sensitive_data" | "marketing" | "immediate_service", boolean>>,
): Promise<void> {
  const rows = Object.entries(choices).map(([document, granted]) => ({
    user_id: userId,
    document: document as "terms",
    version: consentVersion,
    granted,
  }));
  if (rows.length > 0) await tx.insertInto("consents").values(rows).execute();
}
