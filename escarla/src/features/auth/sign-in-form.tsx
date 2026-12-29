"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button, buttonStyles } from "@/components/ui/button";
import { Field, Input, PasswordInput } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useAction } from "@/components/ui/use-action";
import { Link } from "@/i18n/navigation";
import { resendCode, signIn } from "./actions";
import { ConfirmStage } from "./confirm-stage";

export function SignInForm({ next, demo }: { next?: string; demo: boolean }) {
  const t = useTranslations("auth.signIn");
  const demoText = useTranslations("auth.demo");
  const [unconfirmed, setUnconfirmed] = useState<{ email: string; password: string } | null>(null);
  const emailField = useRef<HTMLInputElement>(null);
  const passwordField = useRef<HTMLInputElement>(null);
  const resend = useAction(resendCode);
  const { onSubmit, pending, error, fields } = useAction(signIn, {
    onRefusal(code) {
      if (code !== "email_unconfirmed") return false;
      const address = emailField.current?.value.trim().toLowerCase() ?? "";
      resend.run({ email: address });
      setUnconfirmed({ email: address, password: passwordField.current?.value ?? "" });
      return true;
    },
  });

  if (unconfirmed) return <ConfirmStage {...unconfirmed} demo={demo} onChange={() => setUnconfirmed(null)} />;
  return (
    <>
      <h1 className="type-display">{t("title")}</h1>
      {next && !error ? <p className="mt-5 text-ink-soft">{t("ended")}</p> : null}
      <form onSubmit={onSubmit} noValidate className="mt-10 grid gap-7">
        {error && Object.keys(fields).length === 0 ? (
          <Notice tone="danger" role="alert">
            {error}
          </Notice>
        ) : null}
        {next ? <input type="hidden" name="next" value={next} /> : null}
        <Field label={t("email")} error={fields.email}>
          <Input ref={emailField} name="email" type="email" inputMode="email" autoComplete="username" maxLength={254} required />
        </Field>
        <Field
          label={t("password")}
          error={fields.password}
          aside={
            <Link href="/forgot" className="type-small -my-2 py-2 text-muted underline underline-offset-4 hover:text-ink">
              {t("forgot")}
            </Link>
          }
        >
          <PasswordInput ref={passwordField} name="password" autoComplete="current-password" maxLength={256} required />
        </Field>
        <Button type="submit" size="lg" width="full" pending={pending}>
          {t("submit")}
        </Button>
      </form>
      <p className="mt-10 border-t border-line pt-6">
        {t("new")}{" "}
        <Link href="/join" className="inline-block py-2 underline decoration-ornament underline-offset-[0.35em]">
          {t("join")}
        </Link>
      </p>
      {demo ? (
        <div className="mt-8 border border-dashed border-line-strong p-5">
          <p className="type-small text-muted">{demoText("exploreBody")}</p>
          {/* Outside the localised routes, so a plain link. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/demo" className={buttonStyles({ variant: "outline", size: "sm", className: "mt-4" })}>
            {demoText("explore")}
          </a>
        </div>
      ) : null}
    </>
  );
}
