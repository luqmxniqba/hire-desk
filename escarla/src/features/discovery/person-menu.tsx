"use client";

import { Ban, Bookmark, BookmarkX, Flag, MoreHorizontal, UserMinus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { useDecisions } from "./decisions";
import type { Somebody } from "./person";

/** Everything else that can be done about someone, always including report and block. */
export function PersonMenu({ person, saved, decided = false, onEnd, tone = "paper", className }: {
  person: Somebody;
  saved: boolean;
  /** Already liked or connected, so "not for me" no longer makes sense. */
  decided?: boolean;
  onEnd?: () => void;
  tone?: "paper" | "ink";
  className?: string;
}) {
  const t = useTranslations("profile.view");
  const decide = useDecisions();
  const mark = decide.marks[person.id];
  const isSaved = mark?.saved ?? saved;
  const { name } = person;
  return (
    <Menu
      tone={tone}
      trigger={
        <button
          type="button"
          aria-label={t("more", { name })}
          className={cn("grid size-11 shrink-0 place-items-center rounded-full text-ink hover:bg-ink/[0.06]", className)}
        >
          <MoreHorizontal aria-hidden className="size-5" strokeWidth={1.5} />
        </button>
      }
    >
      <MenuItem onSelect={() => decide.save(person, !isSaved)}>
        {isSaved ? <BookmarkX aria-hidden strokeWidth={1.5} /> : <Bookmark aria-hidden strokeWidth={1.5} />}
        {isSaved ? t("unsave") : t("save")}
      </MenuItem>
      {decided || mark?.liked ? null : (
        <MenuItem onSelect={() => decide.pass(person)}>
          <X aria-hidden strokeWidth={1.5} />
          {t("pass")}
        </MenuItem>
      )}
      {onEnd ? (
        <MenuItem onSelect={onEnd}>
          <UserMinus aria-hidden strokeWidth={1.5} />
          {t("end")}
        </MenuItem>
      ) : null}
      <MenuSeparator />
      <MenuItem onSelect={() => decide.report(person)}>
        <Flag aria-hidden strokeWidth={1.5} />
        {t("report", { name })}
      </MenuItem>
      <MenuItem tone="danger" onSelect={() => decide.block(person)}>
        <Ban aria-hidden strokeWidth={1.5} />
        {t("block", { name })}
      </MenuItem>
    </Menu>
  );
}
