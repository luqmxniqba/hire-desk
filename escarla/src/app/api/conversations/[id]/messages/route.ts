import type { NextRequest } from "next/server";
import { readMessages } from "@/features/messages/data";
import { refusal, requestLocale } from "@/server/api";
import { DomainError } from "@/server/errors";
import { demandViewer } from "@/server/viewer";

type Context = RouteContext<"/api/conversations/[id]/messages">;

/** The newest messages, or the forty before `before`. Asked for whenever a live event says something changed. */
export async function GET(request: NextRequest, { params }: Context): Promise<Response> {
  try {
    const viewer = await demandViewer();
    const { id } = await params;
    const asked = request.nextUrl.searchParams.get("before");
    const before = asked ? new Date(asked) : undefined;
    if (before && Number.isNaN(before.getTime())) throw new DomainError("invalid_request");
    return Response.json({ ok: true, ...(await readMessages(viewer, id, before)) }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return refusal(error, requestLocale(request));
  }
}
