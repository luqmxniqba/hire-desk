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

export default async function ReportPage({ params }: PageProps<"/[locale]/support/report/[reference]">) {
  const viewer = await requireViewer();
  const { reference } = await params;
  const t = await getTranslations("support.reports");
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t("subject", { reference })} back="/support" />
      <ReportThread viewer={viewer} reference={reference} base="/support" />
    </div>
  );
}
