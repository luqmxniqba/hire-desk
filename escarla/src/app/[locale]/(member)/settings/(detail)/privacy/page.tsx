import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { DeleteAccount } from "@/features/settings/account-settings";
import { Blocked, PrivacySettings } from "@/features/settings/privacy-settings";
import { demonstrationPassword, graceDays } from "@/features/settings/facts";
import { privateMetadata } from "@/lib/seo";
import { asMember, rowsOf, sql } from "@/server/db";
import { requireViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings.sections.privacy");
  return { ...privateMetadata, title: t("title") };
}

export default async function PrivacyPage() {
  const viewer = await requireViewer();
  const t = await getTranslations("settings.sections.privacy");
  const { choices, blocked } = await asMember(viewer.userId, async (tx) => ({
    choices: await tx
      .selectFrom("privacy_settings")
      .select([
        "discoverable", "incognito", "location_precision", "show_distance", "show_recently_active", "read_receipts",
        "typing_indicators", "personalised_ranking", "writing_assistance", "message_retention_days",
      ])
      .where("user_id", "=", viewer.userId)
      .executeTakeFirstOrThrow(),
    blocked: await rowsOf<{ public_id: string; display_name: string; blocked_at: Date }>(tx, sql`app.my_blocks()`),
  }));
  return (
    <>
      <PageHeader title={t("title")} back="/settings" />
      <PrivacySettings initial={choices} incognito={viewer.entitlements.incognito} expiry={viewer.entitlements.message_expiry} />
      <Blocked people={blocked.map((person) => ({ id: person.public_id, name: person.display_name, at: new Date(person.blocked_at).toISOString() }))} />
      <DeleteAccount consent days={await graceDays()} paying={viewer.plan !== "standard"} demo={demonstrationPassword(viewer)} />
    </>
  );
}
