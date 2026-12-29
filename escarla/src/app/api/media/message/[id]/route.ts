import type { NextRequest } from "next/server";
import { isUuid, onceGrace } from "@/features/messages/data";
import { asMember, asSystem } from "@/server/db";
import { isImageSize, readImage } from "@/server/media/process";
import { getViewer } from "@/server/viewer";

const missing = () => new Response(null, { status: 404, headers: { "cache-control": "private, no-store" } });

/**
 * A picture from a conversation. The other person has to have opened it first, and one meant to be
 * opened once is served for thirty seconds and never written to any cache.
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/api/media/message/[id]">): Promise<Response> {
  const { id } = await params;
  const size = request.nextUrl.searchParams.get("size") ?? "m";
  if (!isUuid(id) || !isImageSize(size)) return missing();
  const viewer = await getViewer();
  if (!viewer) return missing();

  const picture = await asMember(viewer.userId, (tx) =>
    tx
      .selectFrom("messages as m")
      .innerJoin("message_attachments as a", "a.message_id", "m.id")
      .select(["m.sender_id", "m.state", "a.view_once", "a.revealed_at", "a.expires_at"])
      .where("m.id", "=", id)
      .executeTakeFirst(),
  );
  if (!picture || picture.state !== "delivered") return missing();
  const mine = picture.sender_id === viewer.userId;
  if (picture.view_once) {
    const until = picture.expires_at ? new Date(picture.expires_at).getTime() + onceGrace : 0;
    if (mine || Date.now() > until) return missing();
  } else if (!mine && !picture.revealed_at) return missing();

  const file = await asSystem((tx) =>
    tx.selectFrom("message_attachments").select("storage_key").where("message_id", "=", id).executeTakeFirst(),
  );
  const bytes = file && (await readImage(file.storage_key, size));
  if (!bytes) return missing();
  return new Response(new Uint8Array(bytes), {
    headers: {
      "cache-control": picture.view_once ? "private, no-store" : "private, max-age=300, must-revalidate",
      vary: "Cookie",
      "content-type": "image/webp",
      "content-disposition": "inline",
      "x-content-type-options": "nosniff",
    },
  });
}
