import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { DeleteAccount, EmailAddress, LanguageAndCurrency, PauseAccount } from "@/features/settings/account-settings";
import { demonstrationPassword, graceDays } from "@/features/settings/facts";
import type { Currency } from "@/i18n/config";
import { privateMetadata } from "@/lib/seo";
import { catalogue, soldIn } from "@/server/billing/catalogue";
import { requireViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings.sections.account");
  return { ...privateMetadata, title: t("title") };
}

export default async function AccountPage() {
  const viewer = await requireViewer();
  const t = await getTranslations("settings.sections.account");
  const demo = demonstrationPassword(viewer);
  const paying = viewer.plan !== "standard";
  return (
    <>
      <PageHeader title={t("title")} back="/settings" />
      {/* What the page is in now, not what was last saved: somebody can arrive by an address in the other language. */}
      <LanguageAndCurrency locale={await getLocale()} currency={viewer.currency as Currency} currencies={soldIn(await catalogue())} />
      <EmailAddress email={viewer.email} demo={demo} />
      {viewer.status === "active" ? <PauseAccount paying={paying} /> : null}
      <DeleteAccount days={await graceDays()} paying={paying} demo={demo} />
    </>
  );
}
