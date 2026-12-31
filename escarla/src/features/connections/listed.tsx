"use client";

import { Heart, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useDecisions } from "@/features/discovery/decisions";
import type { Somebody } from "@/features/discovery/person";
import { PersonMenu } from "@/features/discovery/person-menu";
import { cn } from "@/lib/cn";

export type List = "connected" | "likes" | "saved" | "sent";

/** Takes a card out of its list the moment the decision that put it there is reversed. */
export function Listed({ id, list, className, children }: { id: string; list: List; className?: string; children: ReactNode }) {
  const mark = useDecisions().marks[id];
  const left =
    mark?.gone ||
    (list === "likes" && (mark?.liked || mark?.passed)) ||
    (list === "saved" && mark?.saved === false) ||
    (list === "sent" && mark?.liked === false);
  return left ? null : <li className={cn("animate-fade-in", className)}>{children}</li>;
}

export function LikeBack({ person }: { person: Somebody }) {
  const t = useTranslations("connections");
  const decide = useDecisions();
  return (
    <Button size="sm" onClick={() => void decide.like(person)}>
      <Heart aria-hidden strokeWidth={1.5} />
      {t("likeBack", { name: person.name })}
    </Button>
  );
}

export function TakeBack({ person }: { person: Somebody }) {
  const t = useTranslations("connections");
  const decide = useDecisions();
  return (
    <Button variant="outline" size="sm" onClick={() => decide.unlike(person)}>
      <Undo2 aria-hidden strokeWidth={1.5} />
      {t("takeBack")}
      <span className="sr-only">: {person.name}</span>
    </Button>
  );
}

export function CardMenu({ person, list }: { person: Somebody; list: List }) {
  return <PersonMenu person={person} saved={list === "saved"} decided={list === "connected" || list === "sent"} className="relative z-10 -me-2.5 -mt-2" />;
}
