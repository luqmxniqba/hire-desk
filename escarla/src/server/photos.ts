import "server-only";
import type { PhotoView } from "@/components/ui/member-photo";
import type { Audience, PhotoRefusal } from "@/lib/vocabulary";
import { afterCommit, asMember, asSystem, call, sql, type Tx } from "@/server/db";
import { DomainError } from "@/server/errors";
import { processImage, removeImage } from "@/server/media/process";
import { refuseRemoved } from "@/server/media/removed";
import { holdAccount } from "@/server/safety/cases";
import { raiseSignal } from "@/server/safety/signals";
import type { Viewer } from "@/server/viewer";

export type StoredPhoto = PhotoView & {
  audience: Audience;
  status: "pending" | "approved" | "rejected";
  why: PhotoRefusal | null;
  width: number;
  height: number;
};

/**
 * Stores a photograph for a member. The picture is rebuilt from its pixels first, then compared
 * with everyone else's: a photograph that already belongs to another account waits for a person
 * to look, whatever the review setting says.
 */
export async function addPhoto(viewer: Viewer, bytes: Buffer): Promise<StoredPhoto> {
  // Asked first, before any work on the picture, and again when it's added: several can arrive together.
  const room = async (tx: Tx): Promise<{ next: number }> => {
    const { count, last } = await tx
      .selectFrom("photos")
      .select((eb) => [eb.fn.countAll<number>().as("count"), eb.fn.max("position").as("last")])
      .where("user_id", "=", viewer.userId)
      .where("removed_at", "is", null)
      .executeTakeFirstOrThrow();
    if (Number(count) >= viewer.entitlements.photo_limit) throw new DomainError("photo_limit");
    return { next: (last ?? -1) + 1 };
  };
  await asSystem(room);

  const image = await processImage(bytes, "photos");
  try {
    await refuseRemoved(viewer.userId, image);
    return await asSystem(async (tx) => {
      await holdAccount(tx, viewer.userId);
      const { next } = await room(tx);
      const twin = await tx
        .selectFrom("photos")
        .select(["id", "user_id"])
        .where("user_id", "<>", viewer.userId)
        .where(sql<boolean>`app.same_picture(content_hash, perceptual_hash, ${image.contentHash}, ${image.perceptualHash}::bit(64))`)
        .executeTakeFirst();
      const review = await call<string>(tx, sql`app.setting('photo_review') #>> '{}'`);
      const status = twin || review !== "automatic" ? "pending" : "approved";
      const row = await tx
        .insertInto("photos")
        .values({
          user_id: viewer.userId,
          position: next,
          storage_key: image.key,
          width: image.width,
          height: image.height,
          veil_data: image.veilData,
          content_hash: image.contentHash,
          perceptual_hash: image.perceptualHash,
          status,
        })
        .returning(["id"])
        .executeTakeFirstOrThrow();
      if (twin) {
        await raiseSignal(tx, {
          userId: viewer.userId,
          kind: "duplicate_photo",
          score: 80,
          detail: { photo: row.id, matches: twin.id, account: twin.user_id },
        });
      }
      return {
        id: row.id,
        veil: image.veilData,
        alt: "",
        access: "clear" as const,
        audience: "everyone" as const,
        status,
        why: null,
        width: image.width,
        height: image.height,
      };
    });
  } catch (error) {
    await removeImage(image.key);
    throw error;
  }
}

export async function removePhoto(viewer: Viewer, id: string): Promise<void> {
  await asMember(viewer.userId, async (tx) => {
    await call(tx, sql`app.remove_photo(${id})`);
    afterCommit(() => sweepDeletedMedia());
  });
}

export async function describePhoto(viewer: Viewer, id: string, alt: string): Promise<void> {
  await asMember(viewer.userId, (tx) =>
    tx.updateTable("photos").set({ alt_text: alt }).where("id", "=", id).where("user_id", "=", viewer.userId).execute(),
  );
}

export async function sharePhoto(viewer: Viewer, id: string, audience: Audience): Promise<void> {
  await asMember(viewer.userId, (tx) =>
    tx.updateTable("photos").set({ audience }).where("id", "=", id).where("user_id", "=", viewer.userId).execute(),
  );
}

/** Puts the member's photographs in the order given. Anything not mentioned keeps its place after them. */
export async function arrangePhotos(viewer: Viewer, order: string[]): Promise<void> {
  await asMember(viewer.userId, async (tx) => {
    for (const [position, id] of order.entries()) {
      await tx.updateTable("photos").set({ position }).where("id", "=", id).where("user_id", "=", viewer.userId).execute();
    }
  });
}

/**
 * Deletes the files behind rows that have gone, however they went. Runs straight after a member
 * removes something and again on a schedule, so a failure is only ever a delay. A picture somebody
 * has reported is evidence, and stays until the report itself is deleted. So does one in a
 * conversation that has to be kept.
 */
export async function sweepDeletedMedia(limit = 200): Promise<number> {
  const queued = await asSystem((tx) =>
    tx
      .selectFrom("media_deletions")
      .select("storage_key")
      .where(({ not, exists, selectFrom }) =>
        not(exists(selectFrom("reports").select("reports.id").whereRef("reports.evidence_media", "=", "media_deletions.storage_key"))),
      )
      .where(({ not, exists, selectFrom }) =>
        not(exists(selectFrom("kept_conversations").select("user_id").where(sql<boolean>`media_deletions.storage_key = any(files)`))),
      )
      .orderBy("queued_at")
      .limit(limit)
      .execute(),
  );
  let done = 0;
  for (const { storage_key: key } of queued) {
    try {
      await removeImage(key);
      await asSystem((tx) => tx.deleteFrom("media_deletions").where("storage_key", "=", key).execute());
      done += 1;
    } catch (error) {
      console.error("[media] a deleted file is still in storage and will be tried again", error);
    }
  }
  return done;
}
