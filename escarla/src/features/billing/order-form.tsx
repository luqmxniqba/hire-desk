"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceCard, Fieldset } from "@/components/ui/choice";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/components/ui/use-action";
import type { Currency } from "@/i18n/config";
import { useFormat } from "@/i18n/format";
import { Link, useRouter } from "@/i18n/navigation";
import { formatMoney } from "@/lib/money";
import type { BillingInterval } from "@/lib/vocabulary";
import { placeOrder } from "./actions";
import { Facts } from "./facts";

export type OrderView = {
  id: string;
  kind: "new" | "now" | "later";
  plan: "premium" | "elite";
  replaces: "premium" | "elite" | null;
  interval: BillingInterval;
  currency: Currency;
  price: number;
  first: number;
  renewal: number;
  credit: number;
  promotion: { code: string; percentOff: number; periods: number } | null;
  startsAt: string;
  renewsAt: string;
  waitsUntil: string;
  coolingOffDays: number;
  coolingOffUntil: string;
};

/**
 * The last step before paying. Everything the law asks to be shown is together, immediately above
 * a button that says, in words and figures, what pressing it costs.
 */
export function OrderForm({ order, simulated }: { order: OrderView; simulated: string | null }) {
  const t = useTranslations("billing.order");
  const n = useTranslations("vocabulary.plan");
  const now = useTranslations("billing.now");
  const locale = useLocale();
  const format = useFormat();
  const router = useRouter();
  const show = useToast();
  const [start, setStart] = useState<"now" | "wait" | null>(order.kind === "later" ? "wait" : null);
  const { onSubmit, pending, error, fields } = useAction(placeOrder, {
    onSuccess: ({ started, startsAt }) => {
      show(started ? t("started", { plan: n(order.plan) }) : t("booked", { plan: n(order.plan), date: date(startsAt) }));
      router.push("/settings/membership");
      router.refresh();
    },
    // The page is drawn again with the price as it now is.
    onRefusal: (code) => {
      if (code === "price_changed") router.refresh();
      return false;
    },
  });
  const date = (at: string) => format.dateTime(new Date(at), "day");
  const money = (minor: number) => formatMoney(minor, order.currency, locale);
  const { plan, interval, kind, promotion } = order;
  const waits = kind === "later" || start === "wait";
  const begins = waits ? order.waitsUntil : order.startsAt;

  const items: [React.ReactNode, React.ReactNode][] = [
    [t("buying"), t("membership", { plan: n(plan), interval })],
    [
      t("price"),
      promotion
        ? t("introductory", { amount: money(order.first), periods: promotion.periods, interval, full: money(order.price) })
        : now("price", { amount: money(order.price), interval }),
    ],
  ];
  if (kind === "later" || (kind === "now" && waits)) {
    items.push([t("begins"), t("beginsBody", { date: date(begins), plan: n(order.replaces!), amount: money(order.first) })]);
    items.push([t("today"), t("nothing")]);
    items.push([t("mind"), t("mindLater", { date: date(begins), days: order.coolingOffDays })]);
  } else {
    if (kind === "now" && order.credit > 0) items.push([t("credit"), t("creditBody", { amount: money(order.credit), plan: n(order.replaces!) })]);
    items.push([
      t("today"),
      waits ? t("nothing") : kind === "now" && order.credit > 0 ? t("todayNet", { amount: money(order.first), credit: money(order.credit) }) : money(order.first),
    ]);
    items.push([
      t("renews"),
      waits
        ? t("renewsBody", { amount: money(order.first), date: date(begins), interval })
        : t("renewsBody", { amount: money(order.renewal), date: date(order.renewsAt), interval }),
    ]);
    items.push([t("mind"), t("mindBody", { days: order.coolingOffDays, date: date(order.coolingOffUntil) })]);
  }
  items.push([t("cancel"), t("cancelBody")], [t("reminders"), t("remindersBody", { interval })]);

  return (
    <form onSubmit={onSubmit} noValidate>
      <input type="hidden" name="id" value={order.id} />
      <input type="hidden" name="plan" value={plan} />
      <input type="hidden" name="interval" value={interval} />
      <input type="hidden" name="code" value={promotion?.code ?? ""} />
      <input type="hidden" name="agreed" value={order.first} />
      {kind === "later" ? (
        <input type="hidden" name="start" value="wait" />
      ) : (
        <Fieldset legend={<span className="type-title">{t("when")}</span>} error={fields.start} className="mb-10">
          <ChoiceCard type="radio" name="start" value="now" checked={start === "now"} onChange={() => setStart("now")} title={t("straight")} detail={t("straightBody")} />
          <ChoiceCard
            type="radio"
            name="start"
            value="wait"
            checked={start === "wait"}
            onChange={() => setStart("wait")}
            title={t("wait", { date: date(order.waitsUntil) })}
            detail={kind === "now" ? t("waitUpgrade", { plan: n(order.replaces!) }) : t("waitBody", { days: order.coolingOffDays })}
          />
        </Fieldset>
      )}
      <h2 className="type-title mb-4">{t("summary")}</h2>
      <Facts items={items} />
      {simulated ? <Notice className="mt-8">{simulated}</Notice> : null}
      {error && !fields.start ? <Notice tone="danger" role="alert" className="mt-8">{error}</Notice> : null}
      <Button type="submit" size="lg" width="full" pending={pending} className="mt-8 h-auto min-h-14 py-3 whitespace-normal">
        {waits ? t("payLater", { amount: money(order.first), date: date(begins) }) : t("pay", { amount: money(order.first) })}
      </Button>
      <p className="type-small mt-4 text-muted">
        {t.rich("terms", {
          terms: (words) => <Link href="/legal/terms" target="_blank" className="text-ink underline underline-offset-4">{words}</Link>,
          policy: (words) => <Link href="/legal/subscriptions" target="_blank" className="text-ink underline underline-offset-4">{words}</Link>,
        })}
      </p>
    </form>
  );
}

/** A code is part of the address, so the price beside the button always comes from the server. */
export function PromotionCode({ plan, interval, code, applied, problem }: {
  plan: string;
  interval: BillingInterval;
  code: string;
  applied: { percent: number; periods: number } | null;
  problem: string | null;
}) {
  const t = useTranslations("billing.order");
  const router = useRouter();
  const [value, setValue] = useState(code);
  const address = (next: string) => ({ pathname: `/settings/membership/${plan}`, query: { ...(interval === "year" ? { interval } : {}), ...(next ? { code: next } : {}) } });
  if (applied) {
    return (
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-medium">{code}</span>
        <span className="text-ink-soft">{t("applied", applied)}</span>
        <Link href={address("")} replace scroll={false} className="type-small underline underline-offset-4">{t("removeCode")}</Link>
      </p>
    );
  }
  return (
    <form
      className="flex max-w-sm items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        router.replace(address(value.trim().toUpperCase()), { scroll: false });
      }}
    >
      <Field label={t("code")} error={problem ?? undefined} className="grow">
        <Input value={value} onChange={(event) => setValue(event.target.value)} maxLength={20} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
      </Field>
      <Button type="submit" variant="outline" className={problem ? "mb-7" : ""}>{t("apply")}</Button>
    </form>
  );
}
