"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceChip } from "@/components/ui/choice";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/components/ui/use-action";
import { CodeInput } from "@/features/auth/code-input";
import { localeDetails, locales, type Currency, type Locale } from "@/i18n/config";
import { useRouter } from "@/i18n/navigation";
import { chooseCurrency, chooseLanguage, confirmEmailChange, deleteAccount, pauseAccount, requestEmailChange } from "./actions";
import { Part } from "./part";
import { PasswordCheck } from "./password-field";

export function LanguageAndCurrency({ locale, currency, currencies }: { locale: Locale; currency: Currency; currencies: Currency[] }) {
  const t = useTranslations("settings");
  const show = useToast();
  // A full load, so that everything on screen, the banner included, changes language together.
  const language = useAction(chooseLanguage, { toast: true, onSuccess: ({ path }) => location.assign(path) });
  const money = useAction(chooseCurrency, { toast: true, onSuccess: () => show(t("saved")) });
  return (
    <>
      <Part title={t("account.language")}>
        <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label={t("account.language")}>
          {locales.map((option) => (
            <ChoiceChip
              key={option}
              type="radio"
              name="locale"
              lang={option}
              defaultChecked={option === locale}
              disabled={language.pending}
              onChange={() => language.run({ locale: option })}
            >
              {localeDetails[option].name}
            </ChoiceChip>
          ))}
        </div>
      </Part>
      <Part title={t("account.currency")} body={t("account.currencyDetail")}>
        <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label={t("account.currency")}>
          {currencies.map((option) => (
            <ChoiceChip key={option} type="radio" name="currency" defaultChecked={option === currency} onChange={() => money.run({ currency: option })}>
              {t(`account.currencies.${option}`)}
            </ChoiceChip>
          ))}
        </div>
      </Part>
    </>
  );
}

export function EmailAddress({ email, demo }: { email: string; demo: string | null }) {
  const t = useTranslations("settings.account.email");
  const show = useToast();
  const router = useRouter();
  const [sent, setSent] = useState<string | null>(null);
  const request = useAction(requestEmailChange, { onSuccess: (data) => setSent(data.email) });
  const confirm = useAction(confirmEmailChange, {
    onSuccess: () => {
      show(t("done"));
      setSent(null);
      router.refresh();
    },
  });
  return (
    <Part title={t("title")} body={t("current", { email })}>
      {sent === null ? (
        <form key="ask" onSubmit={request.onSubmit} noValidate className="grid max-w-md gap-6">
          {request.error && Object.keys(request.fields).length === 0 ? <Notice tone="danger" role="alert">{request.error}</Notice> : null}
          <Field label={t("next")} error={request.fields.email}>
            <Input type="email" name="email" autoComplete="email" inputMode="email" required />
          </Field>
          <PasswordCheck label={t("password")} error={request.fields.password} demo={demo} />
          <Button type="submit" variant="outline" pending={request.pending} className="justify-self-start">{t("submit")}</Button>
        </form>
      ) : (
        <form key="confirm" onSubmit={confirm.onSubmit} noValidate className="grid max-w-md gap-6">
          <Notice role="status">{t("sent", { email: sent })}</Notice>
          <input type="hidden" name="email" value={sent} />
          <Field label={t("code")} error={confirm.fields.code ?? confirm.error ?? undefined}>
            <CodeInput name="code" autoFocus />
          </Field>
          <Button type="submit" pending={confirm.pending} className="justify-self-start">{t("confirm")}</Button>
        </form>
      )}
    </Part>
  );
}

export function PauseAccount({ paying }: { paying: boolean }) {
  const t = useTranslations("settings.account.pause");
  const [open, setOpen] = useState(false);
  const { run, pending } = useAction(pauseAccount, { toast: true });
  return (
    <Part title={t("title")} body={t("body")}>
      <Button variant="outline" onClick={() => setOpen(true)}>{t("submit")}</Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t("confirmTitle")}
        description={paying ? `${t("body")} ${t("membership")}` : t("body")}
        confirm={t("submit")}
        pending={pending}
        onConfirm={() => run({})}
      />
    </Part>
  );
}

/** The same way out, reached from Account or by withdrawing consent in Privacy. */
export function DeleteAccount({ days, paying, demo, consent = false }: { days: number; paying: boolean; demo: string | null; consent?: boolean }) {
  const t = useTranslations("settings.account.delete");
  const p = useTranslations("settings.privacy");
  const [open, setOpen] = useState(false);
  const { onSubmit, pending, error, fields } = useAction(deleteAccount);
  const action = consent ? p("consentAction") : t("submit");
  return (
    <Part id={consent ? "consent" : "delete"} title={consent ? p("consent") : t("title")} body={consent ? p("consentBody") : t("body", { days })}>
      <Button variant={consent ? "outline" : "danger"} className="whitespace-normal" onClick={() => setOpen(true)}>{action}</Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t("confirmTitle")}
        description={[t("body", { days }), paying ? t("membership") : "", t("confirmBody")].filter(Boolean).join(" ")}
      >
        <form onSubmit={onSubmit} noValidate className="grid gap-6">
          {consent ? <input type="hidden" name="consent" value="withdrawn" /> : null}
          <PasswordCheck label={t("password")} error={fields.password ?? error ?? undefined} demo={demo} />
          <Button type="submit" variant="danger" width="full" pending={pending}>{t("submit")}</Button>
        </form>
      </Dialog>
    </Part>
  );
}
