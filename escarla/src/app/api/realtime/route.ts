import type { NextRequest } from "next/server";
import { asMember } from "@/server/db";
import { env } from "@/server/env";
import { conversationTopic, subscribe, userTopic, type RealtimeEvent } from "@/server/realtime";
import { getViewer } from "@/server/viewer";

export const dynamic = "force-dynamic";
/** Long enough to be useful, short enough for hosts that limit a request. The browser reconnects by itself. */
export const maxDuration = 300;

const beat = 25_000;

/**
 * Live updates for the demonstration, as server-sent events. In live mode the browser talks to
 * Supabase Realtime instead and this route answers 404. Events never carry content: they say that
 * something happened, and the page then asks for it through its normal, authorised route.
 */
export async function GET(request: NextRequest): Promise<Response> {
  if (env().supabase) return new Response(null, { status: 404 });
  const viewer = await getViewer();
  if (!viewer) return new Response(null, { status: 401 });
  const { userId } = viewer;
  const own = userTopic(userId);

  const readTopics = async () => {
    const seats = await asMember(userId, (tx) =>
      tx.selectFrom("conversation_members").select("conversation_id").where("user_id", "=", userId).execute(),
    );
    return seats.map((seat) => conversationTopic(seat.conversation_id));
  };

  const encoder = new TextEncoder();
  let stop = () => undefined as void;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const write = (text: string) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop();
        }
      };
      let leave = () => undefined as void;
      const listen = async () => {
        const conversations = await readTopics();
        leave();
        if (!open) return;
        const forward = (event: RealtimeEvent) => write(`data: ${JSON.stringify(event)}\n\n`);
        const off = [
          subscribe([own], (event) => {
            // A new connection brings a new conversation to listen to.
            if (event.event === "connection") void listen();
            forward(event);
          }),
          subscribe(conversations, forward),
        ];
        leave = () => off.forEach((end) => end());
      };
      const timer = setInterval(() => write(": still here\n\n"), beat);
      stop = () => {
        if (!open) return;
        open = false;
        clearInterval(timer);
        leave();
        try {
          controller.close();
        } catch {
          // Already closed by the browser going away.
        }
      };
      request.signal.addEventListener("abort", stop);
      await listen();
      write("retry: 3000\n\n");
    },
    cancel: () => stop(),
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "private, no-store, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
