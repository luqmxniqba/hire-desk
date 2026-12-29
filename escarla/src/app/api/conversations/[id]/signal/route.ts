import { isUuid } from "@/features/messages/data";
import { isSameOrigin, refusal, requestLocale } from "@/server/api";
import { afterCommit, asMember, call, sql } from "@/server/db";
import { DomainError } from "@/server/errors";
import { hitLimit } from "@/server/rate-limit";
import { conversationTopic, publish } from "@/server/realtime";
import { demandViewer } from "@/server/viewer";

/**
 * "I have read this" and "I am writing". Small, frequent and of no consequence if lost, so they
 * travel beside the actions and never in front of them. Each passes on only what the member shares.
 */
export async function POST(request: Request, { params }: RouteContext<"/api/conversations/[id]/signal">): Promise<Response> {
  try {
    if (!isSameOrigin(request)) throw new DomainError("not_permitted");
    const viewer = await demandViewer();
    const { id } = await params;
    const kind = new URL(request.url).searchParams.get("kind");
    if (!isUuid(id) || (kind !== "read" && kind !== "typing")) throw new DomainError("invalid_request");
    if (kind === "typing" && !(await hitLimit("typing", viewer.userId)).allowed) return new Response(null, { status: 204 });
    await asMember(viewer.userId, async (tx) => {
      const shared = await call<boolean>(tx, kind === "read" ? sql`app.mark_read(${id}::uuid)` : sql`app.signal_typing(${id}::uuid)`);
      if (shared) afterCommit(() => publish({ topic: conversationTopic(id), event: kind, payload: { by: viewer.publicId ?? "" } }));
    });
    return new Response(null, { status: 204 });
  } catch (error) {
    return refusal(error, requestLocale(request));
  }
}
