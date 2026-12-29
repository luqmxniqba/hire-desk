import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { SupportOverview } from "@/features/support/views";
import { privateMetadata } from "@/lib/seo";
import { requireViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("support");
  return { ...privateMetadata, title: t("title") };
}

export default async function AccountSupportPage() {
  const viewer = await requireViewer({ allow: ["paused", "suspended", "banned", "deletion_scheduled"] });
  const t = await getTranslations("support");
  return (
    <>
      <PageHeader title={t("title")} back="/account/status">{t("lead")}</PageHeader>
      <SupportOverview viewer={viewer} base="/account/support" />
    </>
  );
}
