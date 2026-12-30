"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceCard, Switch } from "@/components/ui/choice";
import { Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useAction } from "@/components/ui/use-action";
import type { Somebody } from "@/features/discovery/person";
import { homeRegion, regions } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { emergencyCategories, limits, reportCategories, type ReportCategory } from "@/lib/vocabulary";
import { report } from "./actions";
import { legalRemovalHours } from "./pictured";
import { PicturedFields } from "./pictured-fields";
import type { ReportSource } from "./source";

type Receipt = { reference: string; hours: number; blocked: boolean; grave: boolean; removal: boolean };

/**
 * Two short steps and a receipt. The gravest reasons come first, nothing is required beyond the
 * reason, and blocking is offered in the same breath and never forced.
 */
export function ReportDialog({ person, source, open, onOpenChange, onBlocked }: {
  person: Pick<Somebody, "id" | "name">;
  source: ReportSource;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onBlocked?: () => void;
}) {
  return (
    <ReportSteps key={`${person.id}-${open}`} {...{ person, source, open, onOpenChange, onBlocked }} />
  );
}

function ReportSteps({ person, source, open, onOpenChange, onBlocked }: Parameters<typeof ReportDialog>[0]) {
  const t = useTranslations("profile.report");
  const c = useTranslations("common.actions");
  const v = useTranslations("vocabulary.reportCategory");
  const [category, setCategory] = useState<ReportCategory | null>(null);
  const [step, setStep] = useState<"reason" | "details">("reason");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const { run, pending, error, fields } = useAction(report, {
    onSuccess: (data) => {
      setReceipt(data);
      if (data.blocked) onBlocked?.();
    },
  });
  const { name } = person;
  const emergency = regions[homeRegion].emergencyNumber;

  if (receipt) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange} title={t("sentTitle")}>
        <div role="status" className="grid gap-4">
          <p>{receipt.removal ? t("sentRemoval", { reference: receipt.reference, hours: legalRemovalHours }) : t("sentBody", { reference: receipt.reference, hours: receipt.hours })}</p>
          {receipt.blocked ? <p className="text-muted">{t("blocked")}</p> : null}
          {receipt.grave ? <Notice tone="caution">{t("danger", { number: emergency })}</Notice> : null}
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-3">
          <Button onClick={() => onOpenChange(false)}>{c("done")}</Button>
          <Link href="/safety" className="underline decoration-ink/30 underline-offset-4 hover:decoration-ink">
            {t("help")}
          </Link>
        </div>
      </Dialog>
    );
  }

  const title = {
    profile: t("title", { name }),
    photo: t("titlePhoto"),
    message: "message" in source && source.message ? t("titleMessage") : t("titleConversation"),
  }[source.kind];

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title} description={t("body", { name })}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (step === "reason") {
            if (category) setStep("details");
            return;
          }
          const form = new FormData(event.currentTarget);
          run({
            person: person.id,
            category,
            details: form.get("details"),
            block: form.get("block"),
            pictured: form.get("pictured") ?? undefined,
            truth: form.get("truth"),
            source: source.kind,
            ...(source.kind === "photo" ? { photo: source.photo } : {}),
            ...(source.kind === "message" ? { message: source.message } : {}),
          });
        }}
      >
        {step === "reason" ? (
          <>
            <fieldset>
              <legend className="type-small font-medium">{t("reason")}</legend>
              <div className="mt-2 border-t border-line">
                {reportCategories.map((option) => (
                  <ChoiceCard
                    key={option}
                    name="category"
                    value={option}
                    title={v(option)}
                    checked={category === option}
                    onChange={() => setCategory(option)}
                    className="py-3"
                  />
                ))}
              </div>
            </fieldset>
            <div className="sticky bottom-[calc(-1*max(1.5rem,env(safe-area-inset-bottom)))] -mx-5 mt-2 bg-raised px-5 pt-4 pb-6 sm:-bottom-9 sm:-mx-9 sm:px-9 sm:pb-9">
              {category && emergencyCategories.includes(category) ? (
                <Notice tone="danger" role="status" className="mb-4">{t("danger", { number: emergency })}</Notice>
              ) : null}
              <Button type="submit" width="full" disabled={!category}>
                {c("continue")}
              </Button>
            </div>
          </>
        ) : (
          <div className="grid gap-6">
            <p className="flex flex-wrap items-baseline justify-between gap-x-6 border-y border-line py-3">
              <span className="font-medium">{category ? v(category) : null}</span>
              <button type="button" className="type-small text-muted underline underline-offset-4 hover:text-ink" onClick={() => setStep("reason")}>
                {t("change")}
              </button>
            </p>
            {category && emergencyCategories.includes(category) ? (
              <Notice tone="danger">{t("danger", { number: emergency })}</Notice>
            ) : null}
            {/* The dialog has just changed under the reader's hands, so the focus goes to what is new. */}
            {category === "intimate_image_abuse" ? <PicturedFields fields={fields} which={source.kind === "message" && !source.message} autoFocus /> : null}
            <Field label={t("details")} hint={t("detailsHint")} error={fields.details} optional>
              <Textarea name="details" limit={limits.reportDetails} autoFocus={category !== "intimate_image_abuse"} />
            </Field>
            {source.kind === "message" ? <p className="type-small text-muted">{t("attached", { name })}</p> : null}
            <Switch name="block" defaultChecked label={t("block", { name })} className="border-t border-line" />
            {error ? <Notice tone="danger" role="alert">{error}</Notice> : null}
            <Button type="submit" pending={pending} width="full">
              {t("send")}
            </Button>
          </div>
        )}
      </form>
    </Dialog>
  );
}
