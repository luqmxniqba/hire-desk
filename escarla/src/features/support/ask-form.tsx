"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/components/ui/use-action";
import { Link, useRouter } from "@/i18n/navigation";
import type { SupportAnswer } from "@/server/assist/support";
import { findAnswer, openTicket } from "./actions";
import { ticketTopics, type TicketTopic } from "./topics";

/** One form. Looking for an answer first is offered beside sending, never in front of it. */
export function AskForm({ base, emergency }: { base: string; emergency: string }) {
  const t = useTranslations("support");
  const show = useToast();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [topic, setTopic] = useState<TicketTopic | "">("");
  const [found, setFound] = useState<SupportAnswer | null>(null);
  const { onSubmit, pending, error, fields } = useAction(openTicket, {
    onSuccess: ({ id }) => {
      show(t("ask.sent"));
      router.push(`${base}/${id}`);
    },
  });
  const look = useAction(findAnswer, { toast: true, onSuccess: setFound });
  const search = () => {
    const data = new FormData(form.current!);
    look.run({ question: `${data.get("subject")}\n${data.get("message")}`.trim() });
  };

  return (
    <form ref={form} onSubmit={onSubmit} noValidate className="grid gap-7">
      {error && Object.keys(fields).length === 0 ? <Notice tone="danger" role="alert">{error}</Notice> : null}
      <Field label={t("ask.topic")} error={fields.topic}>
        <Select name="topic" value={topic} onChange={(event) => setTopic(event.target.value as TicketTopic)} required>
          <option value="" disabled hidden>{t("ask.topicChoose")}</option>
          {ticketTopics.map((value) => (
            <option key={value} value={value}>{t(`ask.topics.${value}`)}</option>
          ))}
        </Select>
      </Field>
      {topic === "safety" ? (
        <Notice tone="danger" action={<Link href="/safety#helplines" className="underline underline-offset-4">{t("ask.helplines")}</Link>}>
          {t("ask.danger", { number: emergency })}
        </Notice>
      ) : null}
      <Field label={t("ask.subject")} error={fields.subject}>
        <Input name="subject" maxLength={120} required />
      </Field>
      <Field label={t("ask.message")} hint={t("ask.messageHint")} error={fields.message}>
        <Textarea name="message" limit={4000} className="min-h-40" required />
      </Field>
      <div role="status" aria-live="polite">
        {found ? (
          <div className="border-s-2 border-ornament ps-5">
            {found.articles.length === 0 ? (
              <p className="text-ink-soft">{t("answers.none")}</p>
            ) : (
              <>
                <h3 className="type-title">{t("answers.title")}</h3>
                {found.answer ? <p className="mt-2 whitespace-pre-line">{found.answer}</p> : null}
                <ul className="mt-3 grid gap-2.5">
                  {found.articles.map((article) => (
                    <li key={article.slug}>
                      <Link href={`/help/${article.slug}`} target="_blank" className="font-medium underline decoration-ink/30 underline-offset-4 hover:decoration-ink">
                        {article.title}
                      </Link>
                      {found.answer ? null : <p className="type-small text-muted">{article.summary}</p>}
                    </li>
                  ))}
                </ul>
                <p className="type-caption mt-3 text-muted">{t(`answers.${found.source}`)}</p>
              </>
            )}
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Button type="submit" pending={pending}>{t("ask.send")}</Button>
        <Button type="button" variant="quiet" pending={look.pending} onClick={search}>{t("answers.find")}</Button>
      </div>
    </form>
  );
}
