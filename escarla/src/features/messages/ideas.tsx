"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useAction } from "@/components/ui/use-action";
import { suggestOpeners } from "./actions";
import type { Openers } from "./types";

/** Three ways to begin. Choosing one puts it in the box to be changed; nothing is sent from here. */
export function Ideas({ conversation, open, onOpenChange, onChoose }: {
  conversation: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChoose: (idea: string) => void;
}) {
  const t = useTranslations("messages.ideas");
  const [openers, setOpeners] = useState<Openers | null>(null);
  const [round, setRound] = useState(0);
  const { run, pending, error } = useAction(suggestOpeners, { onSuccess: setOpeners });

  useEffect(() => {
    if (open) run({ conversation, round });
  }, [conversation, open, round, run]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t("title")} description={t("body")}>
      {error ? (
        <p role="alert" className="text-danger">{error}</p>
      ) : pending || !openers ? (
        <div role="status" className="grid gap-3">
          <span className="sr-only">{t("working")}</span>
          {[0, 1, 2].map((line) => <Skeleton key={line} className="h-14 w-full" />)}
        </div>
      ) : (
        <>
          <ul className="grid divide-y divide-line border-y border-line">
            {openers.ideas.map((idea) => (
              <li key={idea}>
                <button
                  type="button"
                  onClick={() => {
                    onChoose(idea);
                    onOpenChange(false);
                  }}
                  className="w-full py-4 text-start font-display text-[1.1875rem] leading-snug hover:text-accent"
                >
                  {idea}
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <p className="type-caption max-w-xs text-muted">{t(openers.source)}</p>
            <Button variant="outline" size="sm" onClick={() => setRound((current) => current + 1)}>{t("another")}</Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
