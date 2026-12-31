import "server-only";
import { EventEmitter } from "node:events";
import { env } from "@/server/env";

/**
 * Realtime events say that something changed, never what. The browser fetches the change through
 * the normal, authorised route.
 *
 * Live mode: PostgreSQL broadcasts through Supabase Realtime in the same transaction as the
 * change (see app.broadcast), and publish() does nothing. Demonstration: an in-process bus read
 * by /api/realtime as server-sent events.
 */

export type RealtimeEvent = {
  topic: string;
  event: "message" | "typing" | "read" | "notification" | "connection";
  payload: Record<string, string | boolean>;
};

const holder = globalThis as typeof globalThis & { __escarlaBus?: EventEmitter };
const bus = () => (holder.__escarlaBus ??= new EventEmitter().setMaxListeners(0));

export function publish(event: RealtimeEvent): void {
  if (!env().supabase) bus().emit(event.topic, event);
}

export function subscribe(topics: string[], listener: (event: RealtimeEvent) => void): () => void {
  for (const topic of topics) bus().on(topic, listener);
  return () => {
    for (const topic of topics) bus().off(topic, listener);
  };
}

export const userTopic = (userId: string) => `user:${userId}`;
export const conversationTopic = (conversationId: string) => `conversation:${conversationId}`;
