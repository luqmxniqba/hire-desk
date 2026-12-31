import "server-only";
import { asSystem, call, sql } from "@/server/db";
import { DomainError } from "@/server/errors";
import { raiseSignal } from "@/server/safety/signals";
import type { ProcessedImage } from "./process";

/**
 * An intimate picture that somebody in it never agreed to doesn't come back once it has been taken
 * down. Whoever tries is told so, and a person hears about it.
 */
export async function refuseRemoved(userId: string, image: ProcessedImage): Promise<void> {
  const known = await asSystem(async (tx) => {
    const removed = await call<boolean>(tx, sql`app.picture_was_removed(${image.contentHash}, ${image.perceptualHash}::bit(64))`);
    if (removed) await raiseSignal(tx, { userId, kind: "removed_picture", score: 95 });
    return removed;
  });
  if (known) throw new DomainError("picture_removed");
}
