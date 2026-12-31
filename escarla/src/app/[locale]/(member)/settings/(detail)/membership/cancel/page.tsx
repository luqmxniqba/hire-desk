import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { ButtonLink } from "@/components/ui/button";
import { CancelButton, RefundButton } from "@/features/billing/manage";
import { Part } from "@/features/settings/part";
import { regionalFormat } from "@/i18n/format";
import { redirect } from "@/i18n/navigation";
import { formatMoney } from "@/lib/money";
import { privateMetadata } from "@/lib/seo";
import { catalogue } from "@/server/billing/catalogue";
import { readMembership } from "@/server/billing/membership";
import { coolingOffRefund } from "@/server/billing/service";
import { asMember } from "@/server/db";
import { requireViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("billing.cancel");
  return { ...privateMetadata, title: t("title") };
}

/** Step two of two. What will change, said once, and the button. */
export default async function CancelPage() {
  const viewer = await requireViewer();
  const locale = await getLocale();
  const t = await getTranslations("billing.cancel");
  const n = await getTranslations("vocabulary.plan");
  const { membership, refund, choices, photos, notes } = await asMember(viewer.userId, async (tx) => {
    const current = await readMembership(tx, viewer.userId);
    return {
      membership: current,
      refund: current ? await coolingOffRefund(tx, current) : null,
      choices: await tx.selectFrom("privacy_settings").select(["incognito", "message_retention_days"]).where("user_id", "=", viewer.userId).executeTakeFirst(),
      photos: await tx.selectFrom("photos").select("id").where("user_id", "=", viewer.userId).execute(),
      notes: await tx.selectFrom("private_notes").select("target_id").limit(1).execute(),
    };
  });
  if (!membership || (membership.status === "cancelling" && !refund)) return redirect({ href: "/settings/membership", locale });
  const format = regionalFormat(locale);
  const plan = n(membership.plan);
  const date = format.dateTime(membership.periodEnd, "day");
  const money = (minor: number) => formatMoney(minor, membership.currency, locale);
  const free = (await catalogue()).find((offer) => offer.slug === "standard")?.entitlements.photo_limit ?? 6;
  const losses = [
    choices?.incognito ? t("incognito", { plan }) : null,
    choices?.message_retention_days ? t("expiry") : null,
    photos.length > free ? t("photos", { count: free }) : null,
    notes.length > 0 ? t("notes") : null,
  ].filter((loss) => loss !== null);

  return (
    <>
      <PageHeader title={t("title")} back="/settings/membership" />
      <p className="type-lead max-w-prose text-ink-soft">
        {membership.pending ? t("waiting") : membership.status === "past_due" ? t("pastDue", { plan }) : t("body", { plan, date })}
      </p>
      {losses.length > 0 ? (
        <div className="mt-8">
          <h2 className="font-medium">{t("loses", { date })}</h2>
          <ul className="mt-3 grid max-w-prose gap-2.5">
            {losses.map((loss) => (
              <li key={loss} className="flex gap-3 text-ink-soft">
                <span aria-hidden className="mt-[0.78em] h-px w-3.5 shrink-0 bg-ornament" />
                {loss}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {membership.status === "cancelling" ? null : (
        <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-3">
          <CancelButton />
          <ButtonLink href="/settings/membership" variant="quiet">{t("stay")}</ButtonLink>
        </div>
      )}
      {refund ? (
        <Part
          title={t("refundTitle", { amount: money(refund.returned) })}
          body={t("refundBody", { paid: money(refund.paid), used: refund.used > 0 ? money(refund.used) : "none", plan })}
        >
          <RefundButton amount={money(refund.returned)} />
        </Part>
      ) : null}
    </>
  );
}
