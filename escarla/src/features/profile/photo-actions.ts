"use server";

import { z } from "zod";
import { audiences, limits } from "@/lib/vocabulary";
import { memberAction } from "@/server/action";
import { arrangePhotos, describePhoto, removePhoto, sharePhoto } from "@/server/photos";
import { assessProfileText } from "@/server/safety/assess";

const allow = ["onboarding" as const];
const id = z.uuid();

export const deletePhoto = memberAction({ input: z.object({ id }), allow }, async ({ viewer, input }) => {
  await removePhoto(viewer, input.id);
  return null;
});

export const reorderPhotos = memberAction(
  { input: z.object({ order: z.array(id).max(20) }), allow },
  async ({ viewer, input }) => {
    await arrangePhotos(viewer, input.order);
    return null;
  },
);

export const setPhotoAudience = memberAction(
  { input: z.object({ id, audience: z.enum(audiences) }), allow },
  async ({ viewer, input }) => {
    await sharePhoto(viewer, input.id, input.audience);
    return null;
  },
);

export const setPhotoDescription = memberAction(
  {
    input: z.object({
      id,
      alt: z
        .string()
        .trim()
        .max(limits.photoDescription, "too_long")
        .superRefine((text, context) => {
          const problem = text ? assessProfileText(text) : null;
          if (problem) context.addIssue({ code: "custom", message: problem });
        }),
    }),
    allow,
  },
  async ({ viewer, input }) => {
    await describePhoto(viewer, input.id, input.alt);
    return { alt: input.alt };
  },
);
