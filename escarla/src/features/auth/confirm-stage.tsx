"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/components/ui/use-action";
import { confirmJoin, resendCode } from "./actions";
import { CodeInput } from "./code-input";
import { DemoInbox } from "./demo-inbox";

/**
 * Confirms an email address. Shown after registering, and to anyone who signs in before confirming.
 * The password goes with the code, so the account opens with the one typed here and no other.
 */
export function ConfirmStage({ email, password, demo, onChange }: { email: string; password: string; demo: boolean; onChange: () => void }) {
  const t = useTranslations("auth.verify");
  const show = useToast();
  const [round, setRound] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const confirm = useAction(confirmJoin);
  const resend = useAction(resendCode, {
    toast: true,
    onSuccess: () => {
      show(t("resent"));
      setRound((value) => value + 1);
    },
  });
  useEffect(() => heading.current?.focus(), []);

  return (
    <div className="animate-rise-in">
      <h1 ref={heading} tabIndex={-1} className="type-display outline-none">
        {t("title")}
      </h1>
      <p className="mt-5 text-ink-soft">{t("body", { email })}</p>
      <form
        ref={form}
        onSubmit={(event) => {
          event.preventDefault();
          const answers = new FormData(event.currentTarget);
          answers.set("password", password);
          confirm.run(answers);
        }}
        noValidate
        className="mt-10 grid gap-7"
      >
        {confirm.error && !confirm.fields.code ? (
          <Notice tone="danger" role="alert">
            {confirm.error}
          </Notice>
        ) : null}
        <input type="hidden" name="email" value={email} />
        <Field label={t("code")} error={confirm.fields.code}>
          <CodeInput ref={input} name="code" autoFocus onComplete={() => form.current?.requestSubmit()} />
        </Field>
        <Button type="submit" size="lg" width="full" pending={confirm.pending}>
          {t("submit")}
        </Button>
      </form>
      <div className="mt-6 flex flex-wrap gap-x-8">
        <Button variant="quiet" size="sm" pending={resend.pending} onClick={() => resend.run({ email })}>
          {t("resend")}
        </Button>
        <Button variant="quiet" size="sm" onClick={onChange}>
          {t("change")}
        </Button>
      </div>
      {demo ? (
        <DemoInbox
          round={round}
          onUse={(code) => {
            if (!input.current) return;
            input.current.value = code;
            form.current?.requestSubmit();
          }}
        />
      ) : (
        <p className="type-small mt-8 text-muted">{t("nothing")}</p>
      )}
    </div>
  );
}
