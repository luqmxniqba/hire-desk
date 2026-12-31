import { isUuid } from "@/features/messages/data";
import { deliver, pace } from "@/features/messages/send";
import { isSameOrigin, readPicture, refusal, requestLocale } from "@/server/api";
import { asMember } from "@/server/db";
import { DomainError } from "@/server/errors";
import { processImage, removeImage } from "@/server/media/process";
import { refuseRemoved } from "@/server/media/removed";
import { enforceLimit } from "@/server/rate-limit";
import { demandViewer } from "@/server/viewer";

/** A picture for one person. It is redrawn without its hidden details, and arrives covered. */
export async function POST(request: Request, { params }: RouteContext<"/api/conversations/[id]/picture">): Promise<Response> {
  const locale = requestLocale(request);
  try {
    if (!isSameOrigin(request)) throw new DomainError("not_permitted");
    const viewer = await demandViewer();
    const { id } = await params;
    const query = new URL(request.url).searchParams;
    const client = query.get("client") ?? "";
    if (!isUuid(id) || !isUuid(client)) throw new DomainError("invalid_request");
    await pace(viewer);
    await enforceLimit("photo:upload", viewer.userId);

    // Refused before a large upload is processed; the database checks both again.
    const { open, answered } = await asMember(viewer.userId, async (tx) => ({
      open: await tx.selectFrom("conversations").select("id").where("id", "=", id).executeTakeFirst(),
      answered: await tx.selectFrom("messages").select("id").where("conversation_id", "=", id)
        .where("sender_id", "!=", viewer.userId).limit(1).executeTakeFirst(),
    }));
    if (!open) throw new DomainError("conversation_closed");
    if (!answered) throw new DomainError("images_after_reply");

    const image = await processImage(await readPicture(request), "attachments");
    try {
      await refuseRemoved(viewer.userId, image);
      const result = await deliver(viewer, { kind: "image", conversation: id, client, image, once: query.get("once") === "1" });
      return Response.json({ ok: true, data: result }, { status: 201 });
    } catch (error) {
      await removeImage(image.key).catch(() => undefined);
      throw error;
    }
  } catch (error) {
    return refusal(error, locale);
  }
}
