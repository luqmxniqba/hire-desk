"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { useAction } from "@/components/ui/use-action";
import { keepAccount, resumeAccount } from "@/features/settings/actions";
import { useRouter } from "@/i18n/navigation";
import { appeal } from "./actions";

export function ResumeButton() {
  const t = useTranslations("app.accountStatus.paused");
  const { run, pending } = useAction(resumeAccount, { toast: true });
  return <Button size="lg" pending={pending} onClick={() => run({})}>{t("action")}</Button>;
}

export function KeepAccountButton() {
  const t = useTranslations("app.accountStatus.deletion");
  const { run, pending } = useAction(keepAccount, { toast: true });
  return <Button size="lg" pending={pending} onClick={() => run({})}>{t("action")}</Button>;
}

export function AppealForm({ decision }: { decision: string }) {
  const t = useTranslations("app.accountStatus.appeal");
  const router = useRouter();
  const { onSubmit, pending, error, fields } = useAction(appeal, { onSuccess: () => router.refresh() });
  return (
    <details className="disclosure mt-4">
      <summary className="tap-target inline-flex cursor-pointer items-start gap-3">
        <span className="underline decoration-ink/30 underline-offset-4 hover:decoration-ink">{t("title")}</span>
      </summary>
      <form onSubmit={onSubmit} noValidate className="mt-3 grid gap-5">
        <p className="max-w-prose text-muted">{t("body")}</p>
        <input type="hidden" name="decision" value={decision} />
        <Field label={t("label")} error={fields.statement ?? error ?? undefined}>
          <Textarea name="statement" limit={3000} className="min-h-40" required />
        </Field>
        <Button type="submit" pending={pending} className="justify-self-start">{t("submit")}</Button>
      </form>
    </details>
  );
}
