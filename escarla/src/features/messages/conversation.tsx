"use client";

import { Archive, ArchiveRestore, ArrowDown, Ban, Flag, Lightbulb, MoreHorizontal, ShieldCheck, UserMinus, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { BackButton } from "@/components/app/back-button";
import { Button } from "@/components/ui/button";
import { DemoTag, VerifiedMark } from "@/components/ui/marks";
import { Avatar, MemberPhoto } from "@/components/ui/member-photo";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/components/ui/use-action";
import { useDecisions } from "@/features/discovery/decisions";
import { EndDialog } from "@/features/safety/part-dialogs";
import { useFormat } from "@/i18n/format";
import { Link, useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { archive } from "./actions";
import { Bubble, bubble } from "./bubble";
import { Composer, type ComposerHandle } from "./composer";
import { Ideas } from "./ideas";
import { helloLimit, type Message, type Thread } from "./types";
import { useThread, type Pending } from "./use-thread";

/** Messages closer together than this, from one person, read as one turn. */
const turn = 5 * 60_000;
/** Two people have the reminder about scams in front of them for this many messages. */
const reminded = 20;
const nearEnd = 140;

type Entry = { key: string; mine: boolean; at: string } & ({ message: Message } | { pending: Pending });

export function Conversation({ thread: data, verified, restricted, translates, now, starter }: {
  thread: Thread;
  verified: boolean;
  restricted: boolean;
  translates: boolean;
  /** The server's clock, so "Today" is the same on both sides of the first render. */
  now: string;
  /** Words to put in an empty box. */
  starter?: string;
}) {
  const t = useTranslations("messages");
  const router = useRouter();
  const decide = useDecisions();
  const { id, person } = data;
  const { name } = person;
  const thread = useThread(data, starter);
  const { messages, outbox, typing, older, replied, readAt } = thread;
  const composer = useRef<ComposerHandle>(null);
  const [ideas, setIdeas] = useState(false);

  // Blocking somebody from here closes the conversation there and then.
  const gone = decide.marks[person.id]?.gone;
  useEffect(() => {
    if (gone) router.replace("/messages");
  }, [gone, router]);

  // Scrolling: stay with the newest message unless they have gone back to read ------------------
  const scroller = useRef<HTMLDivElement>(null);
  const keep = useRef<number | null>(null);
  const atEnd = useRef(true);
  const [behind, setBehind] = useState(false);
  const newest = outbox.at(-1)?.client ?? messages.at(-1)?.id;
  const newestIsMine = outbox.length > 0 || (messages.at(-1)?.mine ?? false);
  const oldest = messages[0]?.id;

  const toEnd = (behavior: ScrollBehavior) => {
    const element = scroller.current;
    element?.scrollTo({ top: element.scrollHeight, behavior });
  };
  const started = useRef(false);
  useLayoutEffect(() => {
    if (atEnd.current || newestIsMine) {
      const calm = !started.current || matchMedia("(prefers-reduced-motion: reduce)").matches;
      toEnd(calm ? "instant" : "smooth");
      started.current = true;
    }
  }, [newest, newestIsMine, typing]);
  // Earlier messages arrive above, and the line being read stays where it is.
  useLayoutEffect(() => {
    const element = scroller.current;
    if (element && keep.current !== null) element.scrollTop = element.scrollHeight - keep.current;
    keep.current = null;
  }, [oldest]);
  const onScroll = () => {
    const element = scroller.current;
    if (!element) return;
    const distance = element.scrollHeight - element.scrollTop - element.clientHeight;
    atEnd.current = distance < nearEnd;
    if (behind === atEnd.current) setBehind(!atEnd.current);
  };
  const loadOlder = () => {
    const element = scroller.current;
    if (element) keep.current = element.scrollHeight - element.scrollTop;
    void thread.loadOlder();
  };

  const mineSoFar = messages.filter((message) => message.mine).length;
  const blocked = restricted ? "restricted" : !verified ? "verify" : !replied && mineSoFar >= helloLimit ? "waiting" : null;
  const quiet = messages.length === 0 && outbox.length === 0;
  const lastMine = messages.findLast((message) => message.mine);

  const entries: Entry[] = [
    ...messages.map((message) => ({ key: message.id, mine: message.mine, at: message.at, message })),
    ...outbox.map((pending) => ({ key: pending.client, mine: true, at: pending.at, pending })),
  ];

  return (
    <section aria-label={t("thread.label", { name })} className="flex min-h-0 flex-1 flex-col">
      <Header {...{ data, typing }} />
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div ref={scroller} onScroll={onScroll} className="min-h-0 flex-1 scroll-pb-20 overflow-y-auto overscroll-contain px-4 lg:px-8">
          <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-end pt-8 pb-5">
            {older ? (
              <Button variant="quiet" size="sm" pending={thread.loading} onClick={loadOlder} className="mx-auto mb-6">
                {t("thread.older")}
              </Button>
            ) : (
              <Opening {...{ data, quiet, blocked: blocked !== null, onIdeas: () => setIdeas(true) }} />
            )}
            {!older && messages.length < reminded ? <Reminder /> : null}
            <div role="log" aria-label={t("thread.label", { name })} aria-live="polite" className="grid">
              {entries.map((entry, index) => (
                <Fragment key={entry.key}>
                  <DayLine at={entry.at} previous={entries[index - 1]?.at} now={now} />
                  <Line
                    {...{ entry, name, now }}
                    previous={entries[index - 1]}
                    next={entries[index + 1]}
                  >
                    {(last) =>
                      "message" in entry ? (
                        <>
                          <span className="sr-only">{entry.mine ? t("thread.you") : name}: </span>
                          <Bubble
                            message={entry.message}
                            conversation={id}
                            name={name}
                            last={last}
                            translates={translates}
                            onChange={thread.receive}
                            onReport={() => decide.report(person, { kind: "message", message: entry.message.id })}
                          />
                          {last ? (
                            <Foot
                              at={entry.at}
                              mine={entry.mine}
                              state={
                                entry.message !== lastMine || entry.message.state !== "delivered" || outbox.length > 0
                                  ? null
                                  : readAt && readAt >= entry.at ? "read" : "sent"
                              }
                            />
                          ) : null}
                        </>
                      ) : (
                        <Unsent
                          pending={entry.pending}
                          last={last}
                          onRetry={() => void thread.submit(entry.pending.text, { client: entry.pending.client })}
                          onDiscard={() => {
                            thread.setDraft(entry.pending.text);
                            thread.discard(entry.pending.client);
                            composer.current?.focus();
                          }}
                        />
                      )
                    }
                  </Line>
                </Fragment>
              ))}
            </div>
            {typing ? (
              <div className="mt-3.5 flex w-fit animate-fade-in items-center gap-1.5 rounded-lg rounded-es-xs border border-line bg-raised px-4 py-4">
                <span className="sr-only">{t("thread.typing", { name })}</span>
                {[0, 1, 2].map((dot) => (
                  <span key={dot} aria-hidden className="size-1.5 animate-breathe rounded-full bg-muted" style={{ animationDelay: `${dot * 180}ms` }} />
                ))}
              </div>
            ) : null}
          </div>
        </div>
        {behind ? (
          <button
            type="button"
            onClick={() => toEnd("smooth")}
            aria-label={t("thread.newest")}
            className="absolute end-4 bottom-4 grid size-11 animate-fade-in place-items-center rounded-full border border-line-strong bg-raised shadow-lift lg:end-8"
          >
            <ArrowDown aria-hidden className="size-5" strokeWidth={1.5} />
          </button>
        ) : null}
      </div>
      <Composer ref={composer} {...{ id, name, thread, blocked, translates }} onIdeas={() => setIdeas(true)} />
      <Ideas
        conversation={id}
        open={ideas}
        onOpenChange={setIdeas}
        onChoose={(idea) => {
          thread.setDraft(idea);
          // After the dialog has handed focus back.
          setTimeout(() => composer.current?.focus(), 60);
        }}
      />
    </section>
  );
}

function Header({ data, typing }: { data: Thread; typing: boolean }) {
  const t = useTranslations("messages");
  const view = useTranslations("profile.view");
  const decide = useDecisions();
  const router = useRouter();
  const show = useToast();
  const [ending, setEnding] = useState(false);
  const { id, person, archived } = data;
  const { name } = person;
  const { run } = useAction(archive, {
    toast: true,
    onSuccess: () => {
      show(archived ? t("menu.unarchived") : t("menu.archived"));
      if (archived) router.refresh();
      else router.push("/messages");
      router.refresh();
    },
  });
  return (
    <header className="flex items-center gap-1 border-b border-line bg-canvas px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 lg:px-8 lg:py-3.5">
      <BackButton fallback="/messages" className="lg:hidden" />
      <Link href={`/members/${person.id}`} className="flex min-w-0 grow items-center gap-3.5 rounded-sm py-1">
        <Avatar photo={person.photo} name={name} className="size-11" />
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <h1 className="truncate font-display text-[1.3125rem] leading-tight">{name}</h1>
            {person.verified ? <VerifiedMark compact className="text-[0.95rem]" /> : null}
          </span>
          <span className="type-caption block truncate text-muted">{typing ? t("list.typing") : person.place}</span>
        </span>
        <span className="sr-only">. {t("thread.profile", { name })}</span>
      </Link>
      <Menu
        trigger={
          <button type="button" aria-label={t("menu.options")} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-ink/[0.06]">
            <MoreHorizontal aria-hidden className="size-5" strokeWidth={1.5} />
          </button>
        }
      >
        <MenuItem onSelect={() => router.push(`/members/${person.id}`)}>
          <UserRound aria-hidden strokeWidth={1.5} />
          {t("thread.profile", { name })}
        </MenuItem>
        <MenuItem onSelect={() => run({ conversation: id, archived: !archived })}>
          {archived ? <ArchiveRestore aria-hidden strokeWidth={1.5} /> : <Archive aria-hidden strokeWidth={1.5} />}
          {archived ? t("menu.unarchive") : t("menu.archive")}
        </MenuItem>
        <MenuItem onSelect={() => setEnding(true)}>
          <UserMinus aria-hidden strokeWidth={1.5} />
          {view("end")}
        </MenuItem>
        <MenuSeparator />
        <MenuItem onSelect={() => decide.report(person, { kind: "message" })}>
          <Flag aria-hidden strokeWidth={1.5} />
          {t("menu.reportConversation", { name })}
        </MenuItem>
        <MenuItem tone="danger" onSelect={() => decide.block(person)}>
          <Ban aria-hidden strokeWidth={1.5} />
          {view("block", { name })}
        </MenuItem>
      </Menu>
      <EndDialog
        person={person}
        open={ending}
        onOpenChange={setEnding}
        onDone={() => {
          router.push("/messages");
          router.refresh();
        }}
      />
    </header>
  );
}

/** The top of every conversation: who this is and since when, and a way in if nothing has been said. */
function Opening({ data, quiet, blocked, onIdeas }: { data: Thread; quiet: boolean; blocked: boolean; onIdeas: () => void }) {
  const t = useTranslations("messages");
  const format = useFormat();
  const { person } = data;
  return (
    <div className={cn("mb-8 grid justify-items-center gap-1 text-center", quiet && "my-auto pb-8")}>
      <MemberPhoto photo={person.photo} sizes="128px" quiet className="aspect-[4/5] w-24 lg:w-28" />
      <p className="mt-4 font-display text-[1.5rem] leading-tight">
        {person.name}, <span className="figures-tabular">{person.age}</span>
      </p>
      <p className="type-small text-muted">{t("thread.connected", { date: format.dateTime(new Date(data.connectedAt), "day") })}</p>
      {person.isDemo ? <DemoTag className="mt-2 text-muted" /> : null}
      {person.headline && quiet ? (
        <p className="mt-4 max-w-sm font-display text-[1.25rem] leading-snug font-light text-balance italic">{person.headline}</p>
      ) : null}
      {quiet && !blocked ? (
        <>
          <Button variant="outline" size="sm" className="mt-6" onClick={onIdeas}>
            <Lightbulb aria-hidden strokeWidth={1.5} />
            {t("composer.ideas")}
          </Button>
          <p className="type-caption mt-3 max-w-xs text-muted">{t("thread.hello", { name: person.name })}</p>
        </>
      ) : null}
    </div>
  );
}

function Reminder() {
  const t = useTranslations("messages.thread");
  return (
    <aside className="type-small mx-auto mb-8 flex max-w-lg gap-3.5 border-y border-line py-4 text-ink-soft">
      <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-ornament-text" strokeWidth={1.5} />
      <p>
        <span className="font-medium text-ink">{t("safetyTitle")}. </span>
        {t("safetyBody")}{" "}
        <Link href="/help/spotting-scams" className="whitespace-nowrap underline underline-offset-4">{t("safetyMore")}</Link>
      </p>
    </aside>
  );
}

const dayKey = (at: string) => new Date(at).toDateString();

function DayLine({ at, previous, now }: { at: string; previous?: string; now: string }) {
  const t = useTranslations("messages.thread");
  const format = useFormat();
  if (previous && dayKey(previous) === dayKey(at)) return null;
  const yesterday = new Date(new Date(now).getTime() - 864e5).toISOString();
  const label =
    dayKey(at) === dayKey(now) || at > now ? t("today") : dayKey(at) === dayKey(yesterday) ? t("yesterday") : format.dateTime(new Date(at), "day");
  return <p className={cn("type-caption text-center text-muted", previous ? "mt-8 mb-4" : "mb-4")} suppressHydrationWarning>{label}</p>;
}

/** Places one message, close to its neighbours when they belong to the same turn. */
function Line({ entry, previous, next, children }: {
  entry: Entry;
  previous?: Entry;
  next?: Entry;
  children: (last: boolean) => React.ReactNode;
}) {
  const together = (a?: Entry, b?: Entry) =>
    Boolean(a && b && a.mine === b.mine && Math.abs(new Date(b.at).getTime() - new Date(a.at).getTime()) < turn && dayKey(a.at) === dayKey(b.at));
  const joined = together(previous, entry);
  return (
    <div className={cn("grid", joined ? "mt-1" : previous && dayKey(previous.at) === dayKey(entry.at) && "mt-4")}>
      {children(!together(entry, next))}
    </div>
  );
}

function Foot({ at, mine, state }: { at: string; mine: boolean; state: "read" | "sent" | null }) {
  const t = useTranslations("messages.thread");
  const format = useFormat();
  return (
    <p className={cn("type-caption figures-tabular mt-1 text-muted", mine && "text-end")}>
      <time dateTime={at}>{format.dateTime(new Date(at), "time")}</time>
      {state ? ` · ${t(state)}` : null}
    </p>
  );
}

function Unsent({ pending, last, onRetry, onDiscard }: { pending: Pending; last: boolean; onRetry: () => void; onDiscard: () => void }) {
  const t = useTranslations("messages");
  const c = useTranslations("common.actions");
  return (
    <div className="grid justify-items-end">
      <div className={cn(bubble(true, last), "opacity-70")}>{pending.text}</div>
      {pending.problem ? (
        <div role="alert" className="type-small mt-1 max-w-md text-end text-danger">
          {t("thread.failed")}. {pending.problem}
          <span className="ms-2 inline-flex gap-4">
            <button type="button" className="tap-target underline underline-offset-4" onClick={onRetry}>{c("retry")}</button>
            <button type="button" className="tap-target underline underline-offset-4" onClick={onDiscard}>{c("edit")}</button>
          </span>
        </div>
      ) : last ? (
        <p className="type-caption mt-1 text-muted">{t("thread.sending")}</p>
      ) : null}
    </div>
  );
}
