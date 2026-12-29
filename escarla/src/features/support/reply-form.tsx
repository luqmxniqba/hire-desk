"use client";

import { useTranslations } from "next-intl";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/components/ui/use-action";
import { useRouter } from "@/i18n/navigation";
import { addToTicket } from "./actions";

export function ReplyForm({ ticket, closed }: { ticket: string; closed: boolean }) {
  const t = useTranslations("support.ticket");
  const show = useToast();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const { onSubmit, pending, error, fields } = useAction(addToTicket, {
    onSuccess: () => {
      form.current?.reset();
      show(t("sent"));
      router.refresh();
    },
  });
  return (
    <form ref={form} onSubmit={onSubmit} noValidate className="mt-10 grid gap-5 border-t border-line pt-7">
      {closed ? <p className="text-muted">{t("closed")}</p> : null}
      <input type="hidden" name="ticket" value={ticket} />
      <Field label={t("reply")} error={fields.message ?? error ?? undefined}>
        <Textarea name="message" limit={4000} className="min-h-32" required />
      </Field>
      <Button type="submit" pending={pending} className="justify-self-start">{t("send")}</Button>
    </form>
  );
}
