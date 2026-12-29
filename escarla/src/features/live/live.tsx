"use client";

import { createContext, use, useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useRouter } from "@/i18n/navigation";

export type LiveEvent = {
  topic: string;
  event: "message" | "typing" | "read" | "notification" | "connection";
  payload: Record<string, string | boolean>;
};

export type Transport =
  /** Server-sent events from this site: the demonstration. */
  | { kind: "stream" }
  /** Private Supabase Realtime channels. */
  | { kind: "supabase"; url: string; key: string };

type Listener = (event: LiveEvent) => void;
type Channel = { subscribe: (listener: Listener) => () => void; join: (topic: string) => () => void };

const Context = createContext<Channel>({ subscribe: () => () => undefined, join: () => () => undefined });

const names = ["message", "typing", "read", "notification", "connection"] as const;

/**
 * Fetches the token that lets a page into its own channels. The library asks for it with every
 * heartbeat, so one answer is kept for almost as long as it is good.
 */
function tokenKeeper(onSignedOut: () => void) {
  let held: { token: string | null; until: number } = { token: null, until: 0 };
  let asking: Promise<void> | null = null;
  const ask = async () => {
    const response = await fetch("/api/realtime/token");
    if (response.ok) held = (await response.json()) as typeof held;
    else if (response.status === 401) {
      held = { token: null, until: Infinity };
      onSignedOut();
    }
  };
  return async () => {
    if (held.until <= Date.now()) await (asking ??= ask().finally(() => (asking = null)));
    return held.token;
  };
}

/**
 * Keeps an open page up to date. Events only say that something changed; what changed is fetched
 * through the ordinary routes. If the connection drops, coming back to the page catches up.
 */
export function LiveProvider({ transport, userId, children }: { transport: Transport; userId: string; children: ReactNode }) {
  const router = useRouter();
  const listeners = useRef(new Set<Listener>());
  const joiner = useRef<(topic: string) => () => void>(() => () => undefined);
  const wanted = useRef(new Map<string, () => void>());

  const emit = useCallback((event: LiveEvent) => listeners.current.forEach((listener) => listener(event)), []);

  // Counts in the navigation come from the server, so a refresh brings them all up to date together.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const listener: Listener = ({ event }) => {
      if (event !== "notification" && event !== "connection") return;
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 250);
    };
    const all = listeners.current;
    all.add(listener);
    let left = 0;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") left = Date.now();
      else if (left && Date.now() - left > 20_000) {
        router.refresh();
        emit({ topic: "", event: "message", payload: {} });
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(timer);
      all.delete(listener);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [emit, router]);

  const url = transport.kind === "supabase" ? transport.url : null;
  const key = transport.kind === "supabase" ? transport.key : null;
  useEffect(() => {
    if (!url || !key) {
      const source = new EventSource("/api/realtime");
      source.onmessage = (message) => emit(JSON.parse(message.data as string) as LiveEvent);
      return () => source.close();
    }
    let ended = false;
    let close = () => undefined as void;
    void (async () => {
      const { createClient } = await import("@supabase/supabase-js");
      if (ended) return;
      const client = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        // Signed out from another device: the server takes this page away.
        accessToken: tokenKeeper(() => {
          ended = true;
          router.refresh();
        }),
      });
      close = () => void client.removeAllChannels();
      // A channel joined before the token is here would be refused, and tried again seconds later.
      await client.realtime.setAuth();
      if (ended) return;
      const own = `user:${userId}`;
      const join = (topic: string) => {
        const channel = client.channel(topic, { config: { private: true } });
        for (const event of names) {
          channel.on("broadcast", { event }, ({ payload }) => emit({ topic, event, payload: (payload ?? {}) as LiveEvent["payload"] }));
        }
        let before = false;
        channel.subscribe((status) => {
          if (status !== "SUBSCRIBED") return;
          // Catches up on what was said before anybody was listening, or while the connection was down.
          if (topic !== own) emit({ topic, event: "message", payload: {} });
          else if (before) emit({ topic, event: "notification", payload: {} });
          before = true;
        });
        return () => void client.removeChannel(channel);
      };
      joiner.current = join;
      join(own);
      for (const topic of wanted.current.keys()) wanted.current.set(topic, join(topic));
    })();
    return () => {
      ended = true;
      joiner.current = () => () => undefined;
      close();
    };
  }, [emit, key, router, url, userId]);

  const value = useMemo<Channel>(
    () => ({
      subscribe(listener) {
        listeners.current.add(listener);
        return () => void listeners.current.delete(listener);
      },
      join(topic) {
        wanted.current.set(topic, joiner.current(topic));
        return () => {
          wanted.current.get(topic)?.();
          wanted.current.delete(topic);
        };
      },
    }),
    [],
  );
  return <Context value={value}>{children}</Context>;
}

/** Calls back for every event, until unmounted. Pass a topic to join a conversation's channel too. */
export function useLive(listener: Listener, topic?: string): void {
  const channel = use(Context);
  const latest = useRef(listener);
  useEffect(() => {
    latest.current = listener;
  }, [listener]);
  useEffect(() => channel.subscribe((event) => latest.current(event)), [channel]);
  useEffect(() => (topic ? channel.join(topic) : undefined), [channel, topic]);
}
