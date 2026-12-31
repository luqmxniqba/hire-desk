"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useAction } from "@/components/ui/use-action";
import { passTwoStep, signOut, useRecoveryCode as redeemRecoveryCode } from "./actions";
import { CodeInput } from "./code-input";

export function TwoStepForm({ next }: { next?: string }) {
  const t = useTranslations("auth.twoStep");
  const [recovery, setRecovery] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const code = useAction(passTwoStep);
  const saved = useAction(redeemRecoveryCode);
  const leave = useAction(signOut);
  const active = recovery ? saved : code;
  return (
    <>
      <h1 className="type-display">{recovery ? t("recoveryTitle") : t("title")}</h1>
      <p className="mt-5 text-ink-soft">{recovery ? t("recoveryBody") : t("body")}</p>
      <form ref={form} key={recovery ? "recovery" : "app"} onSubmit={active.onSubmit} noValidate className="mt-10 grid gap-7">
        {active.error && Object.keys(active.fields).length === 0 ? (
          <Notice tone="danger" role="alert">
            {active.error}
          </Notice>
        ) : null}
        {next ? <input type="hidden" name="next" value={next} /> : null}
        {recovery ? (
          <Field label={t("recovery")} error={saved.fields.recovery}>
            <Input name="recovery" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={40} autoFocus required className="figures-tabular" />
          </Field>
        ) : (
          <Field label={t("code")} error={code.fields.code}>
            <CodeInput name="code" autoFocus onComplete={() => form.current?.requestSubmit()} />
          </Field>
        )}
        <Button type="submit" size="lg" width="full" pending={active.pending}>
          {t("submit")}
        </Button>
      </form>
      <div className="mt-6 flex flex-wrap gap-x-8">
        <Button variant="quiet" size="sm" onClick={() => setRecovery((value) => !value)}>
          {recovery ? t("useApp") : t("useRecovery")}
        </Button>
        <Button variant="quiet" size="sm" pending={leave.pending} onClick={() => leave.run()}>
          {t("signOut")}
        </Button>
      </div>
    </>
  );
}
