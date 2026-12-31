"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { ChoiceCard, Fieldset } from "@/components/ui/choice";
import { Notice } from "@/components/ui/notice";
import { legalRemovalHours, picturedAnswers, type Pictured } from "./pictured";

/** Who is in the picture and, if it's them, the one declaration the law asks for. Used wherever a report is made. */
export function PicturedFields({ answers = picturedAnswers, which = false, autoFocus = false, fields }: {
  answers?: readonly Pictured[];
  /** For a report about a whole conversation, which doesn't say which picture it means. */
  which?: boolean;
  autoFocus?: boolean;
  fields: Record<string, string>;
}) {
  const t = useTranslations("common.pictured");
  const [answer, setAnswer] = useState<Pictured | null>(null);
  return (
    <>
      <Fieldset legend={t("question")} hint={which ? t("which") : undefined} error={fields.pictured}>
        <div className="mt-2 border-t border-line">
          {answers.map((value, position) => (
            <ChoiceCard
              key={value}
              name="pictured"
              value={value}
              title={t(value)}
              checked={answer === value}
              onChange={() => setAnswer(value)}
              autoFocus={autoFocus && position === 0}
              className="py-3"
            />
          ))}
        </div>
      </Fieldset>
      {answer && answer !== "no" ? (
        <div className="grid gap-4">
          <Notice role="status">{t("promise", { hours: legalRemovalHours })}</Notice>
          <ChoiceCard type="checkbox" name="truth" title={t("truth")} error={fields.truth} className="border-b-0 py-1" />
        </div>
      ) : null}
    </>
  );
}
