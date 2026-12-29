"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { useAction } from "@/components/ui/use-action";
import { limits, type Prompt } from "@/lib/vocabulary";
import type { ProfileAdvice } from "@/server/assist";
import { suggestProfile } from "./assist-actions";
import { PromptFields } from "./fields";

/** The parts of a profile that are written rather than chosen, with help on request. */
export function WordsFields({ value, promptLimit, errors }: {
  value: { headline: string; occupation: string; introduction: string; prompts: { prompt: Prompt; answer: string }[] };
  promptLimit: number;
  errors: Record<string, string>;
}) {
  const t = useTranslations("profile");
  const [introduction, setIntroduction] = useState(value.introduction);
  const [advice, setAdvice] = useState<ProfileAdvice | null>(null);
  const headline = useRef<HTMLTextAreaElement>(null);
  const { run, pending } = useAction(suggestProfile, { onSuccess: setAdvice, toast: true });
  return (
    <div className="grid gap-10">
      <Field label={t("fields.headline")} hint={t("fields.headlineHint")} error={errors.headline}>
        {/* One line of thought, which may need two lines of a phone to be seen whole. */}
        <Textarea
          ref={headline}
          name="headline"
          rows={1}
          defaultValue={value.headline}
          limit={limits.headline}
          onKeyDown={(event) => (event.key === "Enter" ? event.preventDefault() : undefined)}
          className="min-h-12"
        />
      </Field>
      <div>
        <Field label={t("fields.introduction")} hint={t("fields.introductionHint")} error={errors.introduction}>
          <Textarea
            name="introduction"
            value={introduction}
            onChange={(event) => setIntroduction(event.target.value)}
            limit={limits.introduction}
            className="min-h-44"
          />
        </Field>
        <div className="mt-2">
          <Button
            variant="quiet"
            size="sm"
            pending={pending}
            disabled={introduction.trim().length < 20}
            onClick={() => run({ headline: headline.current?.value ?? "", introduction })}
          >
            {pending ? t("assist.working") : t("assist.open")}
          </Button>
          {introduction.trim().length < 20 ? <p className="type-caption text-muted">{t("assist.empty")}</p> : null}
        </div>
        <div aria-live="polite">
          {advice ? (
            <section className="mt-4 animate-rise-in border-s-2 border-ornament bg-raised px-5 py-5">
              <h3 className="type-title">{t("assist.title")}</h3>
              <p className="type-caption mt-1 text-muted">{t(`assist.source.${advice.source}`)}</p>
              {advice.source === "model" ? (
                <>
                  <p className="mt-4 whitespace-pre-line">{advice.introduction}</p>
                  <p className="type-small mt-3 text-muted">{advice.note}</p>
                </>
              ) : (
                <ul className="mt-4 grid gap-3">
                  {advice.tips.map((tip) => (
                    <li key={tip.key}>{t(`assist.tips.${tip.key}`, { phrase: tip.phrase ?? "" })}</li>
                  ))}
                </ul>
              )}
              <div className="mt-4 flex flex-wrap gap-x-7">
                {advice.source === "model" ? (
                  <Button
                    variant="quiet"
                    size="sm"
                    onClick={() => {
                      setIntroduction(advice.introduction);
                      setAdvice(null);
                    }}
                  >
                    {t("assist.use")}
                  </Button>
                ) : null}
                <Button variant="quiet" size="sm" onClick={() => setAdvice(null)}>
                  {t("assist.dismiss")}
                </Button>
              </div>
            </section>
          ) : null}
        </div>
      </div>
      <Field label={t("fields.occupation")} hint={t("fields.occupationHint")} optional error={errors.occupation}>
        <Input name="occupation" defaultValue={value.occupation} maxLength={limits.occupation} autoComplete="organization-title" />
      </Field>
      <PromptFields value={value.prompts} limit={promptLimit} errors={errors} />
    </div>
  );
}
