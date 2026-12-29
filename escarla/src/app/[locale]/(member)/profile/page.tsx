import { ChevronRight, CreditCard, LifeBuoy, MapPin, Settings, ShieldCheck, Wrench } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { ComponentType } from "react";
import { SignOutButton } from "@/components/app/sign-out-button";
import { ButtonLink } from "@/components/ui/button";
import { VerifiedMark } from "@/components/ui/marks";
import { MemberPhoto } from "@/components/ui/member-photo";
import { completeness, readDraft, type Draft } from "@/features/profile/data";
import { profileSections, whereToFinish, type ProfileSection } from "@/features/profile/sections";
import type { Locale } from "@/i18n/config";
import { regionalFormat } from "@/i18n/format";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { languageNamer } from "@/lib/language-name";
import { privateMetadata } from "@/lib/seo";
import { typeset } from "@/lib/typography";
import { audienceFields } from "@/lib/vocabulary";
import { placeName } from "@/server/areas";
import { requireViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("profile.editor");
  return { ...privateMetadata, title: t("title") };
}

/** What each part says at the moment, so the list doubles as a proof-read. */
async function summaries(draft: Draft, locale: Locale): Promise<Record<ProfileSection, string>> {
  const v = await getTranslations("vocabulary");
  const own = await getTranslations("vocabulary.languageName");
  const t = await getTranslations("profile.editor");
  const language = languageNamer(locale, (code) => (own.has(code as "bfi") ? own(code as "bfi") : null));
  const p = await getTranslations("profile.photos");
  const format = regionalFormat(locale);
  const list = (items: string[]) => (items.length > 0 ? format.list(items, { type: "unit", style: "short" }) : "");
  const shared = new Set(audienceFields.map((field) => draft.audience[field] ?? "everyone"));
  return {
    photographs: draft.photos.length > 0 ? p("count", { count: draft.photos.length, limit: Math.max(draft.photos.length, 1) }) : "",
    words: draft.headline ? typeset(draft.headline) : "",
    about: [draft.displayName, draft.pronouns].filter(Boolean).join(" · "),
    identity: [
      draft.seeking.length > 0 ? list(draft.seeking.map((value) => v(`gender.${value}`))) : "",
      `${draft.ageMin}–${draft.ageMax}`,
    ].filter(Boolean).join(" · "),
    intentions: list(draft.intentions.map((value) => v(`intention.${value}`))),
    place: [
      draft.areaId ? await placeName(locale, draft.areaId, "area") : "",
      list(draft.languages.map(language)),
    ].filter(Boolean).join(" · "),
    interests: list(draft.interests.slice(0, 5).map((value) => v(`interest.${value}`))),
    tone: v(`tone.${draft.tone}`),
    visibility: shared.size === 1 ? v(`audience.${[...shared][0]!}`) : t("mixed"),
  };
}

export default async function ProfilePage() {
  const viewer = await requireViewer();
  const locale = await getLocale();
  const t = await getTranslations("profile.editor");
  const nav = await getTranslations("app.nav");
  const plan = await getTranslations("vocabulary.plan");
  const draft = await readDraft(viewer.userId);
  const { done, total, missing } = completeness(draft, viewer.verified);
  const summary = await summaries(draft, locale);
  const [next] = missing;
  const [first] = draft.photos;

  const others: { href: string; label: string; icon: ComponentType<{ className?: string; strokeWidth?: number }>; aside?: string }[] = [
    { href: "/settings", label: nav("settings"), icon: Settings },
    { href: "/settings/membership", label: nav("membership"), icon: CreditCard, aside: plan(viewer.plan) },
    ...(viewer.entitlements.places ? [{ href: "/places", label: nav("places"), icon: MapPin }] : []),
    { href: "/support", label: nav("support"), icon: LifeBuoy },
    { href: "/safety", label: nav("safety"), icon: ShieldCheck },
  ];

  return (
    <div className="page-width page-gutter w-full pt-8 pb-16 lg:pt-14 lg:pb-28">
      <div className="grid gap-12 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-4">
          <div className="flex items-end gap-6 lg:sticky lg:top-32 lg:block">
            <MemberPhoto photo={first ?? null} sizes="(min-width: 64rem) 28vw, 8rem" className="aspect-[4/5] w-32 shrink-0 sm:w-44 lg:w-full" priority />
            <div className="min-w-0 lg:mt-6">
              <h1 className="type-heading lg:type-display">{viewer.displayName}</h1>
              {viewer.verified ? <VerifiedMark className="type-small mt-1.5 flex text-ink-soft" /> : null}
              <ButtonLink href={`/members/${viewer.publicId}`} variant="outline" size="sm" className="mt-4 whitespace-normal lg:mt-5">
                {t("preview")}
              </ButtonLink>
            </div>
          </div>
        </div>

        <div className="min-w-0 lg:col-span-7 lg:col-start-6">
          <section className="mb-9">
            <p className="flex items-baseline justify-between gap-6">
              <span className="font-medium">{next ? t("completeness", { done, total }) : t("complete")}</span>
              {next ? (
                <Link href={whereToFinish[next]} className="type-small underline decoration-ink/30 underline-offset-4 hover:decoration-ink">
                  {t(`missing.${next}`)}
                </Link>
              ) : null}
            </p>
            <span aria-hidden className="mt-3 flex gap-1.5">
              {Array.from({ length: total }, (_, index) => (
                <span key={index} className={cn("h-0.5 grow", index < done ? "bg-ornament" : "bg-line-strong")} />
              ))}
            </span>
          </section>
          <ul className="divide-y divide-line border-y border-line">
            {profileSections.map((section) => (
              <li key={section}>
                <Link href={`/profile/edit/${section}`} className="group flex min-h-18 items-center gap-6 py-3.5">
                  <span className="min-w-0 grow sm:grid sm:grid-cols-[13rem_minmax(0,1fr)] sm:items-baseline sm:gap-6">
                    <span className="block font-medium">{t(`sections.${section}`)}</span>
                    <span className="block truncate text-muted">{summary[section] || "–"}</span>
                  </span>
                  <ChevronRight aria-hidden className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" strokeWidth={1.5} />
                </Link>
              </li>
            ))}
          </ul>
          {/* The rest of "You". On a desk these live in the menu under the portrait. */}
          <ul className="mt-12 lg:hidden">
            {others.map(({ href, label, icon: Icon, aside }) => (
              <li key={href}>
                <Link href={href} className="flex min-h-14 items-center gap-4">
                  <Icon aria-hidden className="size-5 text-muted" strokeWidth={1.5} />
                  <span className="grow">{label}</span>
                  {aside ? <span className="text-muted">{aside}</span> : null}
                </Link>
              </li>
            ))}
            {viewer.staff ? (
              <li>
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                <a href="/admin" className="flex min-h-14 items-center gap-4">
                  <Wrench aria-hidden className="size-5 text-muted" strokeWidth={1.5} />
                  {nav("administration")}
                </a>
              </li>
            ) : null}
            <li><SignOutButton /></li>
          </ul>
        </div>
      </div>
    </div>
  );
}
