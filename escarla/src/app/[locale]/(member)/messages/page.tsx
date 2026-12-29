import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Empty } from "@/components/ui/empty";
import { privateMetadata } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("messages");
  return { ...privateMetadata, title: t("title") };
}

/** The list is drawn by the layout. This is what waits beside it on a wide screen. */
export default async function MessagesPage() {
  const t = await getTranslations("messages.empty.choose");
  return (
    <div className="grid flex-1 place-content-center px-10">
      <Empty title={t("title")}>{t("body")}</Empty>
    </div>
  );
}
