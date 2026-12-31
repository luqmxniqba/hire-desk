"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLive } from "@/features/live/live";
import { useRouter } from "@/i18n/navigation";
import { newId } from "@/lib/plain-http";
import { send } from "./actions";
import type { Caution, Message, Page, Thread } from "./types";

/** Written here and not yet answered by the server. */
export type Pending = { client: string; text: string; at: string; problem: string | null };

/** What someone was writing, kept while they look at another conversation. In memory only, never on the device. */
const drafts = new Map<string, string>();

const seen = ({ picture }: Message) => picture?.state === "open" || picture?.state === "opened";

function merge(current: Message[], incoming: Message[]): Message[] {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) {
    const known = byId.get(message.id);
    // An answer that was asked for earlier can arrive later, and nobody can un-open a picture.
    byId.set(message.id, known && message.picture && seen(known) && !seen(message) ? { ...message, picture: known.picture } : message);
  }
  return [...byId.values()].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
}

/** A page is complete between its ends, so anything of theirs that is missing from it has been taken down. */
function withoutRemoved(current: Message[], { messages, older }: Page): Message[] {
  const [first] = messages;
  const last = messages.at(-1);
  const here = new Set(messages.map((message) => message.id));
  const gone = (message: Message) =>
    !message.mine && !here.has(message.id) && !(last && message.at > last.at) && !(older && first && message.at < first.at);
  return current.some(gone) ? current.filter((message) => !gone(message)) : current;
}

/** Answers can overtake each other on the way here, and nobody can un-read something. */
const later = (current: string | null, next: string | null) => (current && (!next || next < current) ? current : next);

/** Everything a conversation knows and can do, apart from how it looks. */
export function useThread(thread: Thread, starter?: string) {
  const locale = useLocale();
  const router = useRouter();
  const c = useTranslations("common");
  const { id, person } = thread;
  const base = `/api/conversations/${id}`;

  const [messages, setMessages] = useState(thread.messages);
  const [older, setOlder] = useState(thread.older);
  const [readAt, setReadAt] = useState(thread.readAt);
  const [replied, setReplied] = useState(thread.replied);
  const [outbox, setOutbox] = useState<Pending[]>([]);
  const [nudge, setNudge] = useState<{ text: string; reason: Caution | "other" } | null>(null);
  const [typing, setTyping] = useState(false);
  const [loading, setLoading] = useState(false);
  const [draft, setDraftState] = useState(() => drafts.get(id) ?? starter ?? "");

  const absorb = useCallback((page: Pick<Page, "messages" | "readAt" | "replied">) => {
    setMessages((current) => merge(current, page.messages));
    setReadAt((current) => later(current, page.readAt));
    setReplied((current) => current || page.replied);
    const arrived = new Set(page.messages.map((message) => message.client));
    setOutbox((current) => (current.some((entry) => arrived.has(entry.client)) ? current.filter((entry) => !arrived.has(entry.client)) : current));
  }, []);

  // The page was refreshed around us: take in what it brought, keep everything else.
  const [drawn, setDrawn] = useState(thread);
  if (drawn !== thread) {
    setDrawn(thread);
    absorb(thread);
  }

  const setDraft = useCallback(
    (text: string) => {
      setDraftState(text);
      if (text) drafts.set(id, text);
      else drafts.delete(id);
    },
    [id],
  );

  const fetchPage = useCallback(
    async (query = "") => {
      const response = await fetch(`${base}/messages${query}`, { headers: { "x-escarla-locale": locale } });
      if (response.ok) return (await response.json()) as Page;
      // Over, blocked or signed out: the page itself knows what to say.
      if (response.status < 500) router.refresh();
      return null;
    },
    [base, locale, router],
  );

  // Only the answer to the latest question may say that something is gone.
  const asked = useRef(0);
  const catchUp = useCallback(() => {
    const turn = ++asked.current;
    fetchPage().then((page) => {
      if (!page) return;
      if (turn === asked.current) setMessages((current) => withoutRemoved(current, page));
      absorb(page);
    }, () => undefined);
  }, [absorb, fetchPage]);

  const loadOlder = useCallback(async () => {
    const [first] = messages;
    if (!first || loading) return;
    setLoading(true);
    try {
      const page = await fetchPage(`?before=${encodeURIComponent(first.at)}`);
      if (page) {
        setMessages((current) => merge(current, page.messages));
        setOlder(page.older);
      }
    } catch {
      // Still there the next time they reach the top.
    } finally {
      setLoading(false);
    }
  }, [fetchPage, loading, messages]);

  // Live events -------------------------------------------------------------------------------
  const quiet = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const topic = `conversation:${id}`;
  useLive((event) => {
    if (event.topic !== topic && event.topic !== "") return;
    if (event.event === "typing" && event.payload.by === person.id) {
      setTyping(true);
      clearTimeout(quiet.current);
      quiet.current = setTimeout(() => setTyping(false), 5000);
    } else if (event.event === "message" || (event.event === "read" && event.payload.by === person.id)) {
      if (event.event === "message") {
        clearTimeout(quiet.current);
        setTyping(false);
      }
      catchUp();
    }
  }, topic);
  useEffect(() => () => clearTimeout(quiet.current), []);

  const signal = useCallback(
    (kind: "read" | "typing") =>
      fetch(`${base}/signal?kind=${kind}`, { method: "POST", keepalive: true, headers: { "x-escarla-locale": locale } }).catch(() => null),
    [base, locale],
  );

  // Reading: only while the page is actually in front of somebody --------------------------------
  const lastTheirs = messages.findLast((message) => !message.mine)?.id ?? "none";
  const marked = useRef<string | null>(null);
  useEffect(() => {
    const mark = () => {
      if (document.visibilityState !== "visible" || marked.current === lastTheirs) return;
      marked.current = lastTheirs;
      void signal("read").then((response) => {
        // The numbers in the navigation come from the server.
        if (response?.ok) router.refresh();
        else marked.current = null;
      });
    };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [lastTheirs, router, signal]);

  const lastTyped = useRef(0);
  const onWriting = useCallback(() => {
    if (Date.now() - lastTyped.current < 3000) return;
    lastTyped.current = Date.now();
    void signal("typing");
  }, [signal]);

  // Sending -----------------------------------------------------------------------------------
  const submit = useCallback(
    async (text: string, { confirmed = false, client = newId() }: { confirmed?: boolean; client?: string } = {}) => {
      const entry: Pending = { client, text, at: new Date().toISOString(), problem: null };
      setNudge(null);
      setOutbox((current) => [...current.filter((item) => item.client !== client), entry]);
      const drop = () => setOutbox((current) => current.filter((item) => item.client !== client));
      const fail = (problem: string) =>
        setOutbox((current) => current.map((item) => (item.client === client ? { ...item, problem } : item)));
      try {
        const result = await send({ conversation: id, client, text, confirmed });
        if (!result.ok) return fail(result.error);
        if (result.data.outcome === "nudge") {
          drop();
          setNudge({ text, reason: result.data.reason });
          return;
        }
        const { message } = result.data;
        setMessages((current) => merge(current, [message]));
        drop();
      } catch {
        fail(navigator.onLine ? c("error.title") : c("offline.title"));
      }
    },
    [c, id],
  );

  const discard = useCallback((client: string) => setOutbox((current) => current.filter((item) => item.client !== client)), []);
  const receive = useCallback((message: Message) => setMessages((current) => merge(current, [message])), []);

  return {
    messages, older, readAt, replied, outbox, nudge, typing, loading, draft,
    setDraft, setNudge, loadOlder, submit, discard, receive, onWriting,
  };
}
