"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, PasswordInput } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useAction } from "@/components/ui/use-action";
import { Link } from "@/i18n/navigation";
import { limits } from "@/lib/vocabulary";
import { join } from "./actions";
import { ConfirmStage } from "./confirm-stage";

export function JoinForm({ demo }: { demo: boolean }) {
  const t = useTranslations("auth.join");
  const [chosen, setChosen] = useState<{ email: string; password: string } | null>(null);
  const passwordField = useRef<HTMLInputElement>(null);
  const { onSubmit, pending, error, fields } = useAction(join, {
    onSuccess: ({ email }) => setChosen({ email, password: passwordField.current?.value ?? "" }),
  });

  if (chosen) return <ConfirmStage {...chosen} demo={demo} onChange={() => setChosen(null)} />;
  return (
    <>
      <h1 className="type-display">{t("title")}</h1>
      <p className="mt-5 text-ink-soft">{t("lead")}</p>
      <form onSubmit={onSubmit} noValidate className="mt-10 grid gap-7">
        {error && Object.keys(fields).length === 0 ? (
          <Notice tone="danger" role="alert">
            {error}
          </Notice>
        ) : null}
        <Field label={t("email")} hint={t("emailHint")} error={fields.email}>
          <Input name="email" type="email" inputMode="email" autoComplete="email" maxLength={254} required />
        </Field>
        <Field label={t("password")} hint={t("passwordHint")} error={fields.password}>
          <PasswordInput ref={passwordField} name="password" autoComplete="new-password" minLength={limits.password.min} required />
        </Field>
        <Button type="submit" size="lg" width="full" pending={pending}>
          {t("submit")}
        </Button>
        <p className="type-small text-muted">
          {t.rich("agree", {
            terms: (words) => (
              <Link href="/legal/terms" target="_blank" className="text-ink underline underline-offset-4">
                {words}
              </Link>
            ),
            privacy: (words) => (
              <Link href="/legal/privacy" target="_blank" className="text-ink underline underline-offset-4">
                {words}
              </Link>
            ),
          })}
        </p>
      </form>
      <p className="mt-10 border-t border-line pt-6">
        {t("have")}{" "}
        <Link href="/sign-in" className="inline-block py-2 underline decoration-ornament underline-offset-[0.35em]">
          {t("signIn")}
        </Link>
      </p>
      <p className="type-small mt-2 text-muted">{t("region")}</p>
    </>
  );
}
