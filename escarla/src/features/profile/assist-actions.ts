"use server";

import { getLocale } from "next-intl/server";
import { z } from "zod";
import { limits } from "@/lib/vocabulary";
import { memberAction } from "@/server/action";
import { adviseOnProfile, requireAssistance } from "@/server/assist";

/** Asked for with a button, answered with a suggestion. Nothing is saved. */
export const suggestProfile = memberAction(
  {
    input: z.object({ headline: z.string().max(limits.headline).default(""), introduction: z.string().trim().max(limits.introduction) }),
    limit: "assist",
    allow: ["onboarding"],
  },
  async ({ viewer, input }) => {
    await requireAssistance(viewer);
    return adviseOnProfile(await getLocale(), input);
  },
);
