"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useAction } from "@/components/ui/use-action";
import { legalRemovalHours } from "@/features/safety/pictured";
import { PicturedFields } from "@/features/safety/pictured-fields";
import { reportCategories, type ReportCategory } from "@/lib/vocabulary";
import { sendContactMessage } from "./actions";
import { contactTopics, type ContactTopic } from "./topics";

export function ContactForm({ topic: initial, about, emergency }: {
  topic?: ContactTopic;
  /** The reference of an earlier message that this one adds to. */
  about?: string;
  emergency: string;
}) {
  const t = useTranslations("site.contact");
  const categories = useTranslations("vocabulary.reportCategory");
  const [topic, setTopic] = useState<ContactTopic | "">(initial ?? "");
  const [category, setCategory] = useState<ReportCategory>("other");
  const [sent, setSent] = useState<{ reference: string | null; removal: boolean } | null>(null);
  const done = useRef<HTMLDivElement>(null);
  const { onSubmit, pending, error, fields } = useAction(sendContactMessage, { onSuccess: setSent });

  useEffect(() => {
    if (sent) done.current?.focus();
  }, [sent]);

  if (sent) {
    return (
      <div ref={done} tabIndex={-1} className="border-t border-line-strong pt-8 outline-none">
        <h2 className="type-heading">{t("sentTitle")}</h2>
        {sent.removal ? <p className="mt-4">{t("sentRemoval", { hours: legalRemovalHours })}</p> : null}
        <p className="mt-4 text-ink-soft">{t("sentBody", { number: emergency })}</p>
        {sent.reference ? <p className="figures-tabular mt-4 font-medium">{t("reference", { reference: sent.reference })}</p> : null}
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-7">
      {error && Object.keys(fields).length === 0 ? (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      ) : null}
      {about ? (
        <>
          <p className="text-ink-soft">{t("adding", { reference: about })}</p>
          <input type="hidden" name="reference" value={about} />
          <input type="hidden" name="topic" value="other" />
        </>
      ) : (
        <Field label={t("topic")} error={fields.topic}>
          <Select name="topic" value={topic} onChange={(event) => setTopic(event.target.value as ContactTopic)} required>
            <option value="" disabled hidden>
              {t("topicChoose")}
            </option>
            {contactTopics.map((value) => (
              <option key={value} value={value}>
                {t(`topics.${value}`)}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {topic === "report" ? (
        <>
          <Notice tone="danger" title={t("urgentTitle")}>
            {t("urgentBody", { number: emergency })}
          </Notice>
          <Field label={t("category")} error={fields.category}>
            <Select name="category" value={category} onChange={(event) => setCategory(event.target.value as ReportCategory)}>
              {reportCategories.map((value) => (
                <option key={value} value={value}>
                  {categories(value)}
                </option>
              ))}
            </Select>
          </Field>
        </>
      ) : null}
      {topic === "intimate" ? <PicturedFields answers={["self", "represented"]} fields={fields} /> : null}
      {topic === "report" && category === "intimate_image_abuse" ? <PicturedFields fields={fields} /> : null}
      <div className="grid gap-7 sm:grid-cols-2">
        <Field label={t("name")} error={fields.name}>
          <Input name="name" autoComplete="name" maxLength={80} required />
        </Field>
        <Field label={t("email")} error={fields.email}>
          <Input name="email" type="email" autoComplete="email" inputMode="email" maxLength={254} required />
        </Field>
      </div>
      <Field label={topic === "intimate" ? t("where") : t("message")} hint={topic === "intimate" ? t("whereHint") : t("messageHint")} error={fields.message}>
        <Textarea name="message" rows={7} limit={4000} required />
      </Field>
      <Button type="submit" size="lg" pending={pending} className="justify-self-start">
        {t("send")}
      </Button>
    </form>
  );
}
