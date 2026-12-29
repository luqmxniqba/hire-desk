"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, Input, PasswordInput } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useAction } from "@/components/ui/use-action";
import { Link } from "@/i18n/navigation";
import { limits } from "@/lib/vocabulary";
import { requestReset, resetPassword } from "./actions";
import { CodeInput } from "./code-input";
import { DemoInbox } from "./demo-inbox";

export function ForgotForm({ demo }: { demo: boolean }) {
  const t = useTranslations("auth.forgot");
  const labels = useTranslations("auth");
  const [stage, setStage] = useState<"ask" | "choose" | "done">("ask");
  const [address, setAddress] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const codeField = useRef<HTMLInputElement>(null);
  const ask = useAction(requestReset, {
    onSuccess: ({ email }) => {
      setAddress(email);
      setStage("choose");
    },
  });
  const choose = useAction(resetPassword, { onSuccess: () => setStage("done") });
  useEffect(() => {
    if (stage !== "ask") heading.current?.focus();
  }, [stage]);

  if (stage === "done") {
    return (
      <div className="animate-rise-in">
        <h1 ref={heading} tabIndex={-1} className="type-display outline-none">
          {t("doneTitle")}
        </h1>
        <p className="mt-5 text-ink-soft">{t("doneBody")}</p>
        <ButtonLink href="/sign-in" size="lg" className="mt-10">
          {labels("join.signIn")}
        </ButtonLink>
      </div>
    );
  }
  if (stage === "choose") {
    return (
      <div className="animate-rise-in">
        <h1 ref={heading} tabIndex={-1} className="type-display outline-none">
          {t("newTitle")}
        </h1>
        <p className="mt-5 text-ink-soft">{t("newBody", { email: address })}</p>
        <form onSubmit={choose.onSubmit} noValidate className="mt-10 grid gap-7">
          {choose.error && Object.keys(choose.fields).length === 0 ? (
            <Notice tone="danger" role="alert">
              {choose.error}
            </Notice>
          ) : null}
          <input type="hidden" name="email" value={address} />
          <Field label={labels("verify.code")} error={choose.fields.code}>
            <CodeInput ref={codeField} name="code" />
          </Field>
          <Field label={t("newPassword")} hint={labels("join.passwordHint")} error={choose.fields.password}>
            <PasswordInput name="password" autoComplete="new-password" minLength={limits.password.min} maxLength={limits.password.max} required />
          </Field>
          <Button type="submit" size="lg" width="full" pending={choose.pending}>
            {t("save")}
          </Button>
        </form>
        {demo ? (
          <DemoInbox
            round={0}
            onUse={(code) => {
              if (codeField.current) codeField.current.value = code;
            }}
          />
        ) : null}
      </div>
    );
  }
  return (
    <>
      <h1 className="type-display">{t("title")}</h1>
      <p className="mt-5 text-ink-soft">{t("body")}</p>
      <form onSubmit={ask.onSubmit} noValidate className="mt-10 grid gap-7">
        {ask.error && Object.keys(ask.fields).length === 0 ? (
          <Notice tone="danger" role="alert">
            {ask.error}
          </Notice>
        ) : null}
        <Field label={labels("signIn.email")} error={ask.fields.email}>
          <Input name="email" type="email" inputMode="email" autoComplete="username" maxLength={254} required />
        </Field>
        <Button type="submit" size="lg" width="full" pending={ask.pending}>
          {t("submit")}
        </Button>
      </form>
      <Link href="/sign-in" className="mt-6 inline-block py-2 underline decoration-ornament underline-offset-[0.35em]">
        {t("back")}
      </Link>
    </>
  );
}
