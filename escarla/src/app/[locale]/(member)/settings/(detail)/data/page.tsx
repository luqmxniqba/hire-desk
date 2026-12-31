import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { DownloadData } from "@/features/settings/data-settings";
import { demonstrationPassword } from "@/features/settings/facts";
import { Part, rows } from "@/features/settings/part";
import { regionalFormat } from "@/i18n/format";
import { Link } from "@/i18n/navigation";
import { privateMetadata } from "@/lib/seo";
import { asMember } from "@/server/db";
import { requireViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings.sections.data");
  return { ...privateMetadata, title: t("title") };
}

export default async function DataPage() {
  const viewer = await requireViewer();
  const t = await getTranslations("settings");
  const format = regionalFormat(await getLocale());
  const consents = await asMember(viewer.userId, (tx) =>
    tx
      .selectFrom("consents")
      .distinctOn("document")
      .select(["document", "version", "granted", "recorded_at"])
      .orderBy("document")
      .orderBy("recorded_at", "desc")
      .execute(),
  );
  return (
    <>
      <PageHeader title={t("sections.data.title")} back="/settings" />
      <DownloadData demo={demonstrationPassword(viewer)} />
      <Part title={t("data.consents.title")}>
        <ul className={rows}>
          {consents.map((consent) => {
            const date = format.dateTime(new Date(consent.recorded_at), "day");
            return (
              <li key={consent.document} className="grid gap-x-6 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto]">
                <span>{t(`data.consents.documents.${consent.document}`)}</span>
                <span className="type-small text-muted">
                  {consent.granted ? t("data.consents.granted", { date }) : t("data.consents.declined", { date })}
                  {" · "}
                  {consent.version.startsWith("draft-")
                    ? t("data.consents.draft", { number: consent.version.slice("draft-".length) })
                    : t("data.consents.version", { version: consent.version })}
                </span>
              </li>
            );
          })}
        </ul>
      </Part>
      <Part title={t("data.keep.title")}>
        <p className="max-w-prose text-muted">
          {t.rich("data.keep.body", {
            link: (words) => <Link href="/legal/privacy" className="text-ink underline underline-offset-4">{words}</Link>,
          })}
        </p>
      </Part>
    </>
  );
}
