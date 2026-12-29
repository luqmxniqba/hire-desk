"use server";

import { getLocale } from "next-intl/server";
import { z } from "zod";
import {
  aboutInput, identityInput, intentionsInput, interestsInput, placeInput, privacyInput, ticked, wordsInput,
} from "@/features/profile/schema";
import {
  recordConsent, saveAbout, saveIdentity, saveIntentions, saveInterests, savePlace, savePrivacyChoices, saveWords,
} from "@/features/profile/save";
import { redirect } from "@/i18n/navigation";
import { memberAction } from "@/server/action";
import { asMember, call, sql, type Tx } from "@/server/db";
import { beginVerification } from "@/server/verification";
import type { Viewer } from "@/server/viewer";
import { followingStep, stepIndex, type Step } from "./steps";

/**
 * One action per step. Each saves straight away and remembers how far the person has got, so
 * closing the browser halfway loses nothing.
 */
const allow = ["onboarding" as const];

async function advance(tx: Tx, viewer: Viewer, step: Step): Promise<void> {
  const next = followingStep(step);
  if (!next || stepIndex(viewer.onboardingStep) >= stepIndex(next)) return;
  await tx.updateTable("accounts").set({ onboarding_step: next }).where("id", "=", viewer.userId).execute();
}

/** Saves one step in a single transaction, then opens the next. */
async function complete(viewer: Viewer, step: Step, save: (tx: Tx) => Promise<void>): Promise<never> {
  await asMember(viewer.userId, async (tx) => {
    await save(tx);
    await advance(tx, viewer, step);
  });
  return redirect({ href: `/welcome/${followingStep(step)}`, locale: await getLocale() });
}

export const submitAbout = memberAction({ input: aboutInput, allow }, async ({ viewer, input }) => {
  await saveAbout(viewer, input);
  await complete(viewer, "about", async () => undefined);
});

/** Consent is recorded before the answers it covers, in the same transaction. */
export const submitIdentity = memberAction(
  { input: z.intersection(identityInput, z.object({ consent: ticked.refine(Boolean, "accept") })), allow },
  async ({ viewer, input }) => {
    await complete(viewer, "identity", async (tx) => {
      await recordConsent(tx, viewer.userId, { sensitive_data: true });
      await saveIdentity(tx, viewer, input);
    });
  },
);

export const submitIntentions = memberAction({ input: intentionsInput, allow }, async ({ viewer, input }) => {
  await complete(viewer, "intentions", (tx) => saveIntentions(tx, viewer, input));
});

export const submitPlace = memberAction({ input: placeInput, allow }, async ({ viewer, input }) => {
  await complete(viewer, "place", (tx) => savePlace(tx, viewer, input));
});

export const submitInterests = memberAction({ input: interestsInput, allow }, async ({ viewer, input }) => {
  await complete(viewer, "interests", (tx) => saveInterests(tx, viewer, input));
});

export const submitWords = memberAction({ input: wordsInput, allow }, async ({ viewer, input }) => {
  await complete(viewer, "words", (tx) => saveWords(tx, viewer, input));
});

/** Photographs are saved as they are added, so this only moves on. */
export const submitPhotographs = memberAction({ input: z.object({}), allow }, async ({ viewer }) => {
  await complete(viewer, "photographs", async () => undefined);
});

export const submitPrivacy = memberAction({ input: privacyInput, allow }, async ({ viewer, input }) => {
  await complete(viewer, "privacy", (tx) => savePrivacyChoices(tx, viewer, input));
});

const required = ticked.refine(Boolean, "accept");

export const submitStandards = memberAction(
  { input: z.object({ terms: required, privacy: required, community: required, news: ticked }), allow },
  async ({ viewer, input }) => {
    await asMember(viewer.userId, async (tx) => {
      await recordConsent(tx, viewer.userId, { terms: true, privacy: true, community: true, marketing: input.news });
      await tx.updateTable("notification_settings").set({ email_news: input.news }).where("user_id", "=", viewer.userId).execute();
      await call(tx, sql`app.complete_onboarding()`);
    });
    redirect({ href: "/welcome/verify", locale: await getLocale() });
  },
);

/** Sends the member to the specialist who checks identities. */
export const startVerification = memberAction({ input: z.object({}), limit: "verification" }, ({ viewer }) => beginVerification(viewer));
