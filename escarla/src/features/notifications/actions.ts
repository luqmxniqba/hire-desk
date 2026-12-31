"use server";

import { z } from "zod";
import { memberAction } from "@/server/action";
import { asMember } from "@/server/db";

/** Everything up to the moment the list was drawn. Anything newer stays unread. */
export const markSeen = memberAction({ input: z.object({ until: z.iso.datetime() }) }, async ({ viewer, input }) => {
  await asMember(viewer.userId, (tx) =>
    tx
      .updateTable("notifications")
      .set({ read_at: new Date() })
      .where("user_id", "=", viewer.userId)
      .where("read_at", "is", null)
      .where("created_at", "<=", new Date(input.until))
      .execute(),
  );
  return null;
});
