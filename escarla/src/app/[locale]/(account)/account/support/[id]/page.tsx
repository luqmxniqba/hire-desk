import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app/page-header";
import { SupportThread, ticketTitle } from "@/features/support/views";
import { privateMetadata } from "@/lib/seo";
import { requireViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("support");
  return { ...privateMetadata, title: t("title") };
}

export default async function AccountTicketPage({ params }: PageProps<"/[locale]/account/support/[id]">) {
  const viewer = await requireViewer({ allow: ["paused", "suspended", "banned", "deletion_scheduled"] });
  const { id } = await params;
  const title = await ticketTitle(viewer, id);
  if (!title) notFound();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={title} back="/account/support" />
      <SupportThread viewer={viewer} id={id} />
    </div>
  );
}
