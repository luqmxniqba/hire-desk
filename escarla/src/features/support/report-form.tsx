"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/components/ui/use-action";
import { useRouter } from "@/i18n/navigation";
import { writeAboutReport } from "./actions";

export function ReportForm({ report, base, emergency }: { report: string; base: string; emergency: string }) {
  const t = useTranslations("support");
  const show = useToast();
  const router = useRouter();
  const { onSubmit, pending, error, fields } = useAction(writeAboutReport, {
    onSuccess: ({ id }) => {
      show(t("reports.sent"));
      router.replace(`${base}/${id}`);
    },
  });
  return (
    <form onSubmit={onSubmit} noValidate className="mt-7 grid gap-5">
      <input type="hidden" name="report" value={report} />
      <Field label={t("reports.message")} hint={t("ask.danger", { number: emergency })} error={fields.message ?? error ?? undefined}>
        <Textarea name="message" limit={4000} className="min-h-36" required />
      </Field>
      <Button type="submit" pending={pending} className="justify-self-start">{t("reports.send")}</Button>
    </form>
  );
}
