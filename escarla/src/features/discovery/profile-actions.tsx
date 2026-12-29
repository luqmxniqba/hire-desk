"use client";

import { Bookmark, Heart, MessageCircle, Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { EndDialog } from "@/features/safety/part-dialogs";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { useDecisions } from "./decisions";
import type { Somebody } from "./person";
import { PersonMenu } from "./person-menu";

export type Standing = {
  isSelf: boolean;
  connected: boolean;
  likedByMe: boolean;
  likesMe: boolean;
  saved: boolean;
  conversation: string | null;
};

/** What can be done from a profile. The same controls sit in the opening spread and along the edge of the page. */
export function ProfileActions({ person, standing, compact = false }: { person: Somebody; standing: Standing; compact?: boolean }) {
  const t = useTranslations("profile.view");
  const decide = useDecisions();
  const router = useRouter();
  const [ending, setEnding] = useState(false);
  const mark = decide.marks[person.id];
  const liked = mark?.liked ?? standing.likedByMe;
  const saved = mark?.saved ?? standing.saved;
  const { name } = person;
  const size = compact ? "md" : "lg";

  if (standing.isSelf) {
    return (
      <ButtonLink href="/profile" size={size} variant="outline">
        <Pencil aria-hidden strokeWidth={1.5} />
        {t("edit")}
      </ButtonLink>
    );
  }
  return (
    <div className="flex w-full items-center gap-3">
      {standing.connected && standing.conversation ? (
        <ButtonLink href={`/messages/${standing.conversation}`} size={size} className="grow lg:grow-0">
          <MessageCircle aria-hidden strokeWidth={1.5} />
          {t("message", { name })}
        </ButtonLink>
      ) : liked ? (
        <Button variant="outline" size={size} className="grow lg:grow-0" onClick={() => decide.unlike(person)}>
          <Heart aria-hidden className="fill-current" strokeWidth={1.5} />
          {t("liked")}
          <span className="sr-only">. {t("undoLike")}</span>
        </Button>
      ) : (
        <Button size={size} className="grow lg:grow-0" onClick={() => decide.askLike(person)}>
          <Heart aria-hidden strokeWidth={1.5} />
          {t("like", { name })}
        </Button>
      )}
      {standing.connected ? null : (
        <button
          type="button"
          aria-pressed={saved}
          aria-label={t("save")}
          title={saved ? t("saved") : t("save")}
          onClick={() => decide.save(person, !saved)}
          className={cn(
            "grid shrink-0 place-items-center rounded-sm border border-line-strong text-ink transition-colors hover:border-ink",
            compact ? "size-12" : "size-14",
            saved && "border-ornament text-ornament-text",
          )}
        >
          <Bookmark aria-hidden className={cn("size-5", saved && "fill-current")} strokeWidth={1.5} />
        </button>
      )}
      <PersonMenu
        person={person}
        saved={standing.saved}
        decided={standing.connected || liked}
        onEnd={standing.connected ? () => setEnding(true) : undefined}
        className="-me-2 lg:me-0"
      />
      <EndDialog person={person} open={ending} onOpenChange={setEnding} onDone={() => router.push("/connections")} />
    </div>
  );
}

/** Report and block again at the foot of the page, in words, for anyone who did not look in the menu. */
export function ProfileSafety({ person }: { person: Somebody }) {
  const t = useTranslations("profile.view");
  const decide = useDecisions();
  const { name } = person;
  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-1">
      <Button variant="quiet" onClick={() => decide.report(person)}>{t("report", { name })}</Button>
      <Button variant="quiet" onClick={() => decide.block(person)}>{t("block", { name })}</Button>
    </div>
  );
}
