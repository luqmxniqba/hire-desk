import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app/page-header";
import { readDraft } from "@/features/profile/data";
import { SectionEditor } from "@/features/profile/editor";
import { isProfileSection } from "@/features/profile/sections";
import { regionFor } from "@/i18n/config";
import { privateMetadata } from "@/lib/seo";
import { openAreas } from "@/server/areas";
import { requireViewer } from "@/server/viewer";

type Props = PageProps<"/[locale]/profile/edit/[section]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { section } = await params;
  const t = await getTranslations("profile.editor.sections");
  return { ...privateMetadata, title: isProfileSection(section) ? t(section) : undefined };
}

export default async function EditSectionPage({ params }: Props) {
  const viewer = await requireViewer();
  const { section } = await params;
  if (!isProfileSection(section)) notFound();
  const locale = await getLocale();
  const t = await getTranslations("profile.editor");
  const { consents: _c, privacy: _p, discreet: _d, emailMatches: _m, emailMessages: _e, ...draft } = await readDraft(viewer.userId);
  return (
    <div className="page-gutter mx-auto w-full max-w-[50rem] pt-4 pb-12 lg:pt-12 lg:pb-28">
      <PageHeader title={t(`sections.${section}`)} back="/profile" />
      <SectionEditor
        section={section}
        draft={draft}
        areas={section === "place" ? await openAreas(locale, draft.areaId ?? undefined) : []}
        unit={regionFor(viewer.country).distance}
        promptLimit={viewer.entitlements.prompt_limit}
        photoLimit={viewer.entitlements.photo_limit}
        tones={viewer.entitlements.profile_tones}
      />
    </div>
  );
}
