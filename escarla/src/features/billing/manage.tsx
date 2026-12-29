"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceChip, Fieldset } from "@/components/ui/choice";
import { Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/components/ui/use-action";
import type { Currency } from "@/i18n/config";
import { useRouter } from "@/i18n/navigation";
import { formatMoney } from "@/lib/money";
import { askForRefund, cancel, cancelAndRefund, keep } from "./actions";

export function KeepButton({ children, variant = "primary" }: { children: React.ReactNode; variant?: "primary" | "outline" }) {
  const t = useTranslations("billing");
  const router = useRouter();
  const show = useToast();
  const { run, pending } = useAction(keep, {
    toast: true,
    onSuccess: () => {
      show(t("kept"));
      router.refresh();
    },
  });
  return <Button variant={variant} pending={pending} onClick={() => run({})}>{children}</Button>;
}

/** The second and last step of cancelling. It asks for nothing and offers nothing. */
export function CancelButton({ back = "/settings/membership" }: { back?: string }) {
  const t = useTranslations("billing.cancel");
  const router = useRouter();
  const show = useToast();
  const { run, pending } = useAction(cancel, {
    toast: true,
    onSuccess: () => {
      show(t("done"));
      router.push(back);
      router.refresh();
    },
  });
  return <Button pending={pending} onClick={() => run({})}>{t("confirm")}</Button>;
}

export function RefundButton({ amount, back = "/settings/membership" }: { amount: string; back?: string }) {
  const t = useTranslations("billing.cancel");
  const locale = useLocale();
  const router = useRouter();
  const show = useToast();
  const { run, pending } = useAction(cancelAndRefund, {
    toast: true,
    onSuccess: ({ returned, currency }) => {
      show(t("refunded", { amount: formatMoney(returned, currency as Currency, locale) }));
      router.push(back);
      router.refresh();
    },
  });
  return (
    <Button variant="outline" pending={pending} onClick={() => run({})} className="h-auto min-h-12 py-2.5 whitespace-normal">
      {t("refundConfirm", { amount })}
    </Button>
  );
}

export function AskForRefund({ payment, amount, date }: { payment: string; amount: string; date: string }) {
  const t = useTranslations("billing.refund");
  const p = useTranslations("billing.payments");
  const router = useRouter();
  const show = useToast();
  const [open, setOpen] = useState(false);
  const { onSubmit, pending, error, fields } = useAction(askForRefund, {
    onSuccess: () => {
      setOpen(false);
      show(t("sent"));
      router.refresh();
    },
  });
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      trigger={<button type="button" className="tap-target type-small underline decoration-ink/30 underline-offset-4 hover:decoration-ink">{p("ask")}</button>}
      title={t("title")}
      description={t("body", { amount, date })}
    >
      <form onSubmit={onSubmit} noValidate className="grid gap-7">
        <input type="hidden" name="payment" value={payment} />
        <Fieldset legend={t("kind")} error={fields.kind}>
          <div className="flex flex-wrap gap-2.5">
            {(["billing_error", "goodwill"] as const).map((kind) => (
              <ChoiceChip key={kind} type="radio" name="kind" value={kind}>{t(kind)}</ChoiceChip>
            ))}
          </div>
        </Fieldset>
        <Field label={t("reason")} error={fields.reason ?? (Object.keys(fields).length === 0 ? (error ?? undefined) : undefined)}>
          <Textarea name="reason" limit={1000} className="min-h-32" />
        </Field>
        <Button type="submit" width="full" pending={pending}>{t("send")}</Button>
      </form>
    </Dialog>
  );
}
