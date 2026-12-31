import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ButtonLink } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { notices } from "@/features/notifications/data";
import { NoticeList } from "@/features/notifications/notice-list";
import { privateMetadata } from "@/lib/seo";
import { requireViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.notifications");
  return { ...privateMetadata, title: t("title") };
}

export default async function NotificationsPage() {
  const viewer = await requireViewer();
  const t = await getTranslations("app.notifications");
  const nav = await getTranslations("settings");
  const items = await notices(viewer);
  return (
    <div className="page-width page-gutter w-full pt-8 pb-20 lg:pt-14 lg:pb-32">
      <div className="mx-auto max-w-2xl">
        <header className="mb-7 flex items-end justify-between gap-6 lg:mb-10">
          <h1 className="type-display">{t("title")}</h1>
          <ButtonLink href="/settings/notifications" variant="quiet" size="sm" className="mb-1">{nav("title")}</ButtonLink>
        </header>
        {items.length > 0 ? <NoticeList items={items} /> : <Empty title={t("empty")}>{t("emptyBody")}</Empty>}
      </div>
    </div>
  );
}
