"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { ReportDialog } from "@/features/safety/report-dialog";
import { useFormat } from "@/i18n/format";
import { useRouter } from "@/i18n/navigation";

type Past = { id: string; name: string; ended: string };

/** Somebody who has gone can still be reported, by the person who knew them. */
export function PastPeople({ people }: { people: Past[] }) {
  const t = useTranslations("support.past");
  const format = useFormat();
  const router = useRouter();
  const [chosen, setChosen] = useState<Past | null>(null);
  return (
    <>
      <ul className="divide-y divide-line border-y border-line">
        {people.map((person) => (
          <li key={person.id} className="flex items-center justify-between gap-6 py-3">
            <div className="min-w-0">
              <p className="truncate font-medium">{person.name}</p>
              <p className="type-small text-muted">{t("ended", { date: format.dateTime(new Date(person.ended), "short") })}</p>
            </div>
            <button
              type="button"
              onClick={() => setChosen(person)}
              className="tap-target type-small underline decoration-ink/30 underline-offset-4 hover:decoration-ink"
            >
              {t("report")}<span className="sr-only">: {person.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {chosen ? (
        <ReportDialog
          person={chosen}
          source={{ kind: "message" }}
          open
          onOpenChange={(open) => {
            if (open) return;
            setChosen(null);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}
