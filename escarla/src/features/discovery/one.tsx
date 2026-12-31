"use client";

import { ArrowLeft, ArrowRight, Bookmark, Heart, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Coming } from "@/components/ui/coming";
import { DemoTag, VerifiedMark } from "@/components/ui/marks";
import { MemberPhoto } from "@/components/ui/member-photo";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { typeset } from "@/lib/typography";
import { useDecisions } from "./decisions";
import type { Person } from "./person";
import { PersonMenu } from "./person-menu";
import { bestReason, useReason } from "./reason";

/** Long enough to see that the like was sent, short enough not to wait for. */
const beat = 700;

/**
 * One person at a time, edge to edge. The pages are an ordinary scrolling strip, so on a phone the
 * browser's own physics turn them. Swiping never decides anything: liking somebody is a button.
 */
export function OneAtATime({ people, back, tools, end }: {
  people: Person[];
  back: string;
  tools: ReactNode;
  /** Shown as the last page. */
  end: ReactNode;
}) {
  const t = useTranslations("discover");
  const strip = useRef<HTMLUListElement>(null);
  const [index, setIndex] = useState(0);
  const last = people.length;

  const go = useCallback((to: number) => {
    const element = strip.current;
    if (!element) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollTo({ left: to * element.clientWidth, behavior: calm ? "auto" : "smooth" });
  }, []);

  useEffect(() => {
    const element = strip.current;
    if (!element) return;
    let frame = 0;
    const settle = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setIndex(Math.round(element.scrollLeft / Math.max(1, element.clientWidth))));
    };
    element.addEventListener("scroll", settle, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener("scroll", settle);
    };
  }, []);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLElement && event.target.closest("[role=menu],[role=dialog]")) return;
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    go(Math.min(last, Math.max(0, index + (event.key === "ArrowRight" ? 1 : -1))));
  };

  // On a phone a swipe turns the page. The buttons are still there for anyone who cannot swipe.
  const arrow = "pointer-events-auto grid size-11 place-items-center rounded-full border border-ivory/40 text-ivory transition-colors hover:border-ivory disabled:opacity-30 max-lg:not-focus-visible:sr-only";
  return (
    <section
      data-immersive
      data-tone="ink"
      aria-roledescription="carousel"
      aria-label={t("one.list")}
      onKeyDown={onKeyDown}
      className="relative flex min-h-0 flex-1 flex-col bg-canvas"
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-4 bg-linear-to-b from-obsidian/70 to-transparent px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-10 sm:px-8 lg:static lg:bg-none lg:py-5">
        <Link href={back} className="pointer-events-auto relative inline-flex min-h-11 items-center gap-2.5 rounded-sm pe-3 text-[0.9375rem]">
          <ArrowLeft aria-hidden className="size-5" strokeWidth={1.5} />
          {t("view.gallery")}
          <Coming className="start-7.5 end-3 bottom-1.5 h-px bg-ivory/70" />
        </Link>
        <div className="flex items-center gap-2 lg:gap-5">
          <button type="button" className={arrow} aria-label={t("one.previous")} disabled={index === 0} onClick={() => go(index - 1)}>
            <ArrowLeft aria-hidden className="size-5" strokeWidth={1.5} />
          </button>
          <p aria-live="polite" className="figures-tabular type-small text-center text-ivory/85 lg:min-w-16">
            {index < last ? t("one.position", { index: index + 1, total: last }) : null}
          </p>
          <button type="button" className={arrow} aria-label={t("one.next")} disabled={index >= last} onClick={() => go(index + 1)}>
            <ArrowRight aria-hidden className="size-5" strokeWidth={1.5} />
          </button>
        </div>
        <div className="pointer-events-auto">{tools}</div>
      </div>

      <ul
        ref={strip}
        tabIndex={-1}
        className="scrollbar-none flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain outline-none"
      >
        {people.map((person, position) => (
          <li
            key={person.id}
            aria-roledescription="slide"
            aria-label={t("one.position", { index: position + 1, total: last })}
            inert={position !== index}
            className="h-full w-full shrink-0 snap-center snap-always"
          >
            {Math.abs(position - index) <= 2 ? (
              <Page person={person} current={position === index} onDecided={() => setTimeout(() => go(position + 1), beat)} />
            ) : null}
          </li>
        ))}
        <li inert={index !== last} className="grid h-full w-full shrink-0 snap-center snap-always content-center overflow-y-auto px-6 py-24">
          <div className="mx-auto w-full max-w-xl">{end}</div>
        </li>
      </ul>
    </section>
  );
}

function Page({ person, current, onDecided }: { person: Person; current: boolean; onDecided: () => void }) {
  const t = useTranslations("discover");
  const view = useTranslations("profile.view");
  const v = useTranslations("vocabulary");
  const say = useReason();
  const decide = useDecisions();
  const mark = decide.marks[person.id];
  const saved = mark?.saved ?? person.saved;
  const { name } = person;
  const reason = bestReason(person.reasons);
  const round = "grid size-14 shrink-0 place-items-center rounded-full border border-ivory/45 text-ivory transition-colors hover:border-ivory hover:bg-ivory/10";

  if (mark?.gone) return null;
  return (
    <article className="flex h-full flex-col overflow-y-auto lg:grid lg:grid-cols-[auto_minmax(0,1fr)] lg:overflow-visible">
      {/* On a phone the photograph takes the height the words leave and fades into them, so they never cross a face. */}
      <MemberPhoto
        photo={person.photo}
        priority={current}
        sizes="(min-width: 64rem) 60vh, 100vw"
        className="min-h-44 flex-1 max-lg:-mb-14 max-lg:mask-b-from-60% lg:aspect-[4/5] lg:h-full lg:max-w-[56vw]"
        imageClassName="max-lg:object-[50%_30%]"
      />
      <div className="relative px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] short:pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-10 lg:flex lg:flex-col lg:justify-center-safe lg:overflow-y-auto lg:px-16 lg:py-8 short:lg:py-6 xl:px-24">
        <div className="mx-auto w-full max-w-xl lg:mx-0">
          <p className="mb-3 flex flex-wrap items-center gap-2 empty:hidden">
            {person.likesMe ? <span className="rounded-xs bg-burgundy px-2 py-1 text-[0.8125rem] leading-tight">{t("likesYou")}</span> : null}
            {person.isNew ? <span className="rounded-xs border border-ivory/50 px-2 py-1 text-[0.8125rem] leading-tight">{t("newHere")}</span> : null}
            {person.isDemo ? <DemoTag className="py-1" /> : null}
          </p>
          <div className="flex items-start justify-between gap-4">
            <h2 className="type-display xl:type-hero">
              {name}, <span className="figures-tabular">{person.age}</span>
              <VerifiedMark compact className="ms-3 align-[-0.04em] text-[0.45em]" />
            </h2>
            <PersonMenu person={person} saved={person.saved} tone="ink" className="-me-2 text-ivory hover:bg-ivory/10" />
          </div>
          <p className="mt-1.5 text-ivory/85 lg:mt-3">
            {person.place}
            {person.away ? ` · ${person.away}` : null}
            {person.occupation ? ` · ${typeset(person.occupation)}` : null}
          </p>
          {person.headline ? (
            <p className="mt-4 font-display text-[1.375rem] leading-[1.3] font-light text-balance italic short:mt-3 lg:mt-8 lg:text-[2rem] short:lg:mt-5 short:lg:text-[1.75rem]">
              {typeset(person.headline)}
            </p>
          ) : null}
          {reason ? <p className="type-small mt-4 text-ivory/85 short:mt-3 lg:mt-6 lg:text-base short:lg:mt-4">{say(reason)}</p> : null}
          {person.intentions.length > 0 ? (
            <dl className="mt-7 hidden border-t border-line pt-5 lg:block short:lg:hidden">
              <dt className="type-small text-muted">{view("lookingFor")}</dt>
              <dd className="mt-1">{person.intentions.map((intention) => v(`intention.${intention}`)).join(", ")}</dd>
            </dl>
          ) : null}

          <div className="mt-6 flex items-center gap-3 short:mt-4 lg:mt-9 short:lg:mt-6">
            <button
              type="button"
              className={round}
              aria-label={view("pass")}
              title={view("pass")}
              onClick={() => {
                decide.pass(person);
                onDecided();
              }}
            >
              <X aria-hidden className="size-6" strokeWidth={1.25} />
            </button>
            <button
              type="button"
              className={cn(round, saved && "border-champagne text-champagne")}
              aria-pressed={saved}
              aria-label={view("save")}
              title={view("save")}
              onClick={() => decide.save(person, !saved)}
            >
              <Bookmark aria-hidden className={cn("size-[1.375rem]", saved && "fill-current")} strokeWidth={1.25} />
            </button>
            <Button
              size="lg"
              className="grow lg:grow-0 lg:px-12"
              disabled={mark?.liked}
              onClick={async () => {
                if (await decide.like(person)) onDecided();
              }}
            >
              <Heart aria-hidden className={cn(mark?.liked && "fill-current")} strokeWidth={1.5} />
              {mark?.liked ? view("liked") : view("like", { name })}
            </Button>
          </div>
          <Link
            href={`/members/${person.id}`}
            className="mt-3 inline-flex min-h-11 items-center underline decoration-ivory/40 underline-offset-[0.35em] hover:decoration-ivory short:mt-1 lg:mt-6 short:lg:mt-3"
          >
            {t("open", { name })}
          </Link>
        </div>
      </div>
    </article>
  );
}
