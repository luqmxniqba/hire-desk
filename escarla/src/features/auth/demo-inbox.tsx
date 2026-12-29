"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { demonstrationEmail } from "./actions";

/** Stands in for the visitor's email while nothing is really sent. Never rendered in live mode. */
export function DemoInbox({ round, onUse }: { round: number; onUse: (code: string) => void }) {
  const t = useTranslations("auth.demo");
  const [message, setMessage] = useState<{ subject: string; code: string } | null | undefined>(undefined);
  useEffect(() => {
    let current = true;
    void demonstrationEmail().then((result) => {
      if (current) setMessage(result.ok ? result.data : null);
    });
    return () => {
      current = false;
    };
  }, [round]);
  if (message === undefined) return null;
  return (
    <aside className="mt-10 border border-dashed border-line-strong p-5">
      <h2 className="type-small font-medium">{t("title")}</h2>
      {message ? (
        <>
          <p className="type-small mt-1 text-muted">{t("body")}</p>
          <p className="mt-4">{message.subject}</p>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
            <p className="figures-tabular font-display text-[1.75rem] tracking-[0.18em]">{message.code}</p>
            <Button size="sm" variant="outline" onClick={() => onUse(message.code)}>
              {t("use")}
            </Button>
          </div>
        </>
      ) : (
        <p className="type-small mt-1 text-muted">{t("none")}</p>
      )}
    </aside>
  );
}
