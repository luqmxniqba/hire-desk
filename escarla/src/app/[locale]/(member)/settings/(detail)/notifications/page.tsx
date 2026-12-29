import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { NotificationSettings } from "@/features/settings/notification-settings";
import { privateMetadata } from "@/lib/seo";
import { asMember } from "@/server/db";
import { requireViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings.sections.notifications");
  return { ...privateMetadata, title: t("title") };
}

export default async function NotificationSettingsPage() {
  const viewer = await requireViewer();
  const t = await getTranslations("settings.sections.notifications");
  const choices = await asMember(viewer.userId, (tx) =>
    tx
      .selectFrom("notification_settings")
      .select(["discreet", "email_matches", "email_messages", "email_likes", "email_news"])
      .where("user_id", "=", viewer.userId)
      .executeTakeFirstOrThrow(),
  );
  return (
    <>
      <PageHeader title={t("title")} back="/settings" />
      <NotificationSettings initial={choices} />
    </>
  );
}
