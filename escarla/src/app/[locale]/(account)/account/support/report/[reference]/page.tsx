import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { ReportThread } from "@/features/support/views";
import { privateMetadata } from "@/lib/seo";
import { requireViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("support");
  return { ...privateMetadata, title: t("title") };
}

export default async function AccountReportPage({ params }: PageProps<"/[locale]/account/support/report/[reference]">) {
  const viewer = await requireViewer({ allow: ["paused", "suspended", "banned", "deletion_scheduled"] });
  const { reference } = await params;
  const t = await getTranslations("support.reports");
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t("subject", { reference })} back="/account/support" />
      <ReportThread viewer={viewer} reference={reference} base="/account/support" />
    </div>
  );
}
