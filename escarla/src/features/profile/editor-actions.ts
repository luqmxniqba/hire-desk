"use server";

import type { z } from "zod";
import { memberAction } from "@/server/action";
import { asMember, type Tx } from "@/server/db";
import type { Viewer } from "@/server/viewer";
import {
  saveAbout, saveIdentity, saveIntentions, saveInterests, savePlace, saveTone, saveVisibility, saveWords,
} from "./save";
import {
  aboutInput, identityInput, intentionsInput, interestsInput, placeInput, toneInput, visibilityInput, wordsInput,
} from "./schema";

/** One action for each part of the editor, over the same saving functions the first visit uses. */
const section = <S extends z.ZodType>(input: S, save: (tx: Tx, viewer: Viewer, input: z.output<S>) => Promise<void>) =>
  memberAction({ input }, async ({ viewer, input: values }) => {
    await asMember(viewer.userId, (tx) => save(tx, viewer, values));
    return null;
  });

export const editAbout = memberAction({ input: aboutInput }, async ({ viewer, input }) => {
  await saveAbout(viewer, input);
  return null;
});
export const editIdentity = section(identityInput, saveIdentity);
export const editIntentions = section(intentionsInput, saveIntentions);
export const editPlace = section(placeInput, savePlace);
export const editInterests = section(interestsInput, saveInterests);
export const editWords = section(wordsInput, saveWords);
export const editVisibility = section(visibilityInput, saveVisibility);
export const editTone = section(toneInput, saveTone);
