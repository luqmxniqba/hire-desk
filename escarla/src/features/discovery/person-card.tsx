"use client";

import { Heart } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { DemoTag, VerifiedMark } from "@/components/ui/marks";
import { MemberPhoto } from "@/components/ui/member-photo";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { typeset } from "@/lib/typography";
import { useDecisions } from "./decisions";
import type { Person } from "./person";
import { PersonMenu } from "./person-menu";
import { bestReason, useReason } from "./reason";

const label = "rounded-xs bg-obsidian/80 px-2 py-1 text-[0.8125rem] leading-tight text-ivory";

/** What a card says over the photograph once something has been decided, and how to take it back. */
function Decided({ children, action, onAction }: { children: ReactNode; action: string; onAction: () => void }) {
  return (
    <div data-tone="ink" className="absolute inset-0 z-10 grid animate-fade-in content-center justify-items-center gap-1 bg-obsidian/70 p-4 text-center">
      <p className="type-title">{children}</p>
      <button type="button" onClick={onAction} className="tap-target px-3 underline decoration-ivory/50 underline-offset-4 hover:decoration-ivory">
        {action}
      </button>
    </div>
  );
}

/**
 * One introduction. The photograph leads, then a name, a place, and one reason in words. There are
 * no scores, badges of status or numbers, because this is a person and not a listing.
 */
export function PersonCard({ person, size = "medium", priority = false, sizes, className }: {
  person: Person;
  /** "lead" opens the page as a spread, "small" pairs up on a phone. */
  size?: "lead" | "medium" | "small";
  priority?: boolean;
  sizes: string;
  className?: string;
}) {
  const t = useTranslations("discover");
  const view = useTranslations("profile.view");
  const c = useTranslations("common.actions");
  const say = useReason();
  const decide = useDecisions();
  const mark = decide.marks[person.id];
  if (mark?.gone) return null;

  const lead = size === "lead";
  const reason = bestReason(person.reasons);
  const settled = mark?.liked || mark?.passed;
  const { name } = person;

  return (
    <article className={cn("group relative", lead && "sm:grid sm:grid-cols-2 sm:gap-x-10 lg:grid-cols-12 lg:gap-x-14", className)}>
      <div className={cn("@container relative", lead && "lg:col-span-7")}>
        <MemberPhoto
          photo={person.photo}
          sizes={sizes}
          priority={priority}
          className="aspect-[4/5]"
          imageClassName="transition-transform duration-700 ease-settle group-hover:scale-[1.015]"
        />
        {/* The words of a spread are positioned, so their link ends with them and the photograph needs its own. */}
        {lead ? <Link href={`/members/${person.id}`} aria-hidden tabIndex={-1} className="absolute inset-0" /> : null}
        <div className="absolute inset-x-3 top-3 flex flex-wrap gap-1.5">
          {person.likesMe ? <span className={cn(label, "bg-burgundy")}>{t("likesYou")}</span> : null}
          {person.isNew ? <span className={label}>{t("newHere")}</span> : null}
        </div>
        {person.isDemo ? <DemoTag className="absolute start-3 bottom-3 bg-obsidian/55 text-ivory @max-[13.5rem]:start-2 @max-[13.5rem]:bottom-2" /> : null}
        {mark?.liked ? (
          <Decided action={view("undoLike")} onAction={() => decide.unlike(person)}>{view("liked")}</Decided>
        ) : mark?.passed ? (
          <Decided action={c("undo")} onAction={() => decide.unpass(person)}>{view("pass")}</Decided>
        ) : (
          <button
            type="button"
            onClick={() => void decide.like(person)}
            aria-label={view("like", { name })}
            className="absolute bottom-3 end-3 z-10 grid size-12 place-items-center rounded-full bg-ivory text-burgundy shadow-lift transition-colors duration-200 hover:bg-burgundy hover:text-ivory"
          >
            <Heart aria-hidden className="size-[1.375rem]" strokeWidth={1.5} />
          </button>
        )}
      </div>

      {/* The photograph of a spread is taller than most windows. The words wait at the foot of the window until
          it has passed, so nobody meets a face without a name. */}
      <div className={cn("mt-3.5 flex items-start gap-2", lead && "sm:mt-0 sm:self-end sm:pb-2 lg:sticky lg:bottom-10 lg:col-span-5")}>
        <div className="min-w-0 grow">
          <h3 className={cn(lead ? "type-display" : size === "small" ? "font-display text-[1.25rem] leading-tight sm:text-[1.5rem]" : "type-title")}>
            <Link
              href={`/members/${person.id}`}
              className="outline-offset-4 after:absolute after:inset-0"
              tabIndex={settled ? -1 : undefined}
            >
              {name}, <span className="figures-tabular">{person.age}</span>
              <span className="sr-only">. {t("open", { name })}</span>
            </Link>
            <VerifiedMark compact className={cn("ms-2 align-[-0.06em]", lead ? "text-[0.55em]" : "text-[0.8em]")} />
          </h3>
          <p className={cn("text-muted", size === "small" ? "type-caption mt-0.5 sm:type-small" : "type-small mt-1")}>
            {person.place}
            {person.occupation ? (
              <span className={cn(size === "small" && "hidden sm:inline")}> · {typeset(person.occupation)}</span>
            ) : null}
          </p>
          {lead && person.headline ? (
            <p className="mt-6 max-w-md font-display text-[1.5rem] leading-[1.3] font-light text-balance italic sm:text-[1.75rem]">
              {typeset(person.headline)}
            </p>
          ) : null}
          {reason ? (
            <p className={cn("type-small max-w-sm text-ink-soft", lead ? "mt-6" : "mt-2.5", size === "small" && "hidden sm:block")}>
              {person.level === "strong" ? <span className="font-medium text-ornament-text">{t("strong")}. </span> : null}
              {say(reason)}
            </p>
          ) : null}
        </div>
        <PersonMenu person={person} saved={person.saved} className="relative z-10 -me-2.5 -mt-2" />
      </div>
    </article>
  );
}
