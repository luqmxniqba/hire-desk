import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { StatusNotice } from "@/components/app/status-notice";
import { ButtonLink } from "@/components/ui/button";
import { Avatar, MemberPhoto } from "@/components/ui/member-photo";
import { ConversationRow } from "@/features/connections/conversation-row";
import { admirers } from "@/features/connections/data";
import { introductions } from "@/features/discovery/data";
import { PersonCard } from "@/features/discovery/person-card";
import { conversations } from "@/features/messages/conversations";
import { completeness, readDraft } from "@/features/profile/data";
import { whereToFinish } from "@/features/profile/sections";
import { localeDetails, regionFor, type Locale } from "@/i18n/config";
import { regionalFormat } from "@/i18n/format";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { privateMetadata } from "@/lib/seo";
import { readMembership } from "@/server/billing/membership";
import { asMember } from "@/server/db";
import { requireViewer, type Viewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.home");
  return { ...privateMetadata, title: t("title") };
}

/** Evening begins later in Spanish than in English, and the clock is the member's market, not the server's. */
function partOfDay(locale: Locale, country: string): "morning" | "afternoon" | "evening" {
  const { timeZone } = regionFor(country);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone }).format(new Date()));
  const { afternoon, evening } = localeDetails[locale].greetings;
  return hour >= 5 && hour < afternoon ? "morning" : hour >= afternoon && hour < evening ? "afternoon" : "evening";
}

function Heading({ children, href, action }: { children: ReactNode; href?: string; action?: string }) {
  return (
    <div className="mb-5 flex items-baseline justify-between gap-6 lg:mb-7">
      <h2 className="type-title">{children}</h2>
      {href && action ? (
        <Link href={href} className="type-small -my-2 shrink-0 py-2 underline decoration-ink/30 underline-offset-4 hover:decoration-ink">
          {action}
        </Link>
      ) : null}
    </div>
  );
}

export default async function HomePage() {
  const viewer = await requireViewer();
  const locale = await getLocale();
  const t = await getTranslations("app.home");
  const name = viewer.displayName ?? "";
  const limited = viewer.status === "restricted";
  const [{ people }, everyone, liking] = await Promise.all([
    introductions(viewer, locale),
    conversations(viewer, locale),
    admirers(viewer),
  ]);
  const shown = people.slice(0, 3);
  const fresh = everyone.filter((entry) => !entry.last && !entry.archived);
  const talking = everyone.filter((entry) => entry.last && !entry.archived);
  const recent = [...talking.filter((entry) => entry.unread > 0), ...talking.filter((entry) => entry.unread === 0)].slice(0, 3);

  return (
    <div className="page-width page-gutter w-full pt-8 pb-16 lg:pt-14 lg:pb-28">
      <StatusNotice viewer={viewer} className="mb-10" />
      <header className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
        <h1 className="type-display">{t(`greeting.${partOfDay(locale, viewer.country)}`, { name })}</h1>
        {liking.count > 0 ? (
          <Link href="/connections?list=likes" className="group flex min-h-11 items-center gap-3 lg:pb-2">
            <span aria-hidden className="size-2 rounded-full bg-accent" />
            <span>
              {t("likes.title", { count: liking.count })}.{" "}
              <span className="underline decoration-ink/30 underline-offset-4 group-hover:decoration-ink">
                {viewer.entitlements.see_incoming_likes ? t("likes.see") : t("likes.upgrade")}
              </span>
            </span>
          </Link>
        ) : null}
      </header>

      <section aria-label={t("introductions")} className="mt-10 lg:mt-16">
        {limited ? <Heading>{t("introductions")}</Heading> : <Heading href="/discover" action={t("introductionsAll")}>{t("introductions")}</Heading>}
        {limited ? (
          <p className="max-w-xl border-t border-line pt-6 text-muted">{t("introductionsPaused")}</p>
        ) : shown.length > 0 ? (
          // A row to push along on a phone, a spread on anything wider.
          <ul
            className={cn(
              "scrollbar-none -mx-5 flex snap-x snap-mandatory scroll-px-5 gap-4 overflow-x-auto px-5 pb-1",
              "sm:mx-0 sm:grid sm:grid-cols-3 sm:grid-rows-[auto_auto] sm:gap-x-6 sm:gap-y-0 sm:overflow-visible sm:px-0 lg:grid-cols-[4fr_3fr_3fr] lg:gap-x-12",
            )}
          >
            {shown.map((person, index) => (
              <li
                key={person.id}
                className="w-[78vw] shrink-0 snap-start sm:row-span-2 sm:grid sm:w-auto sm:grid-rows-subgrid"
              >
                <PersonCard
                  person={person}
                  priority={index === 0}
                  sizes={index === 0 ? "(min-width: 64rem) 34vw, (min-width: 40rem) 30vw, 78vw" : "(min-width: 64rem) 25vw, (min-width: 40rem) 30vw, 78vw"}
                  className="sm:row-span-2 sm:grid sm:grid-rows-subgrid [&>:first-child]:self-end"
                />
              </li>
            ))}
          </ul>
        ) : (
          <div className="max-w-xl border-t border-line pt-6">
            <p className="type-heading">{t("introductionsNone")}</p>
            <p className="mt-3 text-muted">{t("introductionsNoneBody")}</p>
            <ButtonLink href="/profile/edit/identity" variant="outline" className="mt-6">{t("introductionsNoneAction")}</ButtonLink>
          </div>
        )}
      </section>

      <div className="mt-16 grid gap-16 lg:mt-24 lg:grid-cols-12 lg:gap-14">
        <section className="min-w-0 lg:col-span-7">
          <Heading href="/messages" action={t("messagesAll")}>{t("messages")}</Heading>
          {recent.length > 0 ? (
            <ul className="divide-y divide-line border-y border-line">
              {recent.map((conversation) => (
                <li key={conversation.id}>
                  <ConversationRow conversation={conversation} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="border-t border-line pt-5 text-muted">{t("messagesNone")}</p>
          )}
        </section>
        <section className="lg:col-span-4 lg:col-start-9">
          <Heading>{t("matches")}</Heading>
          {fresh.length > 0 ? (
            <ul className="scrollbar-none -mx-5 flex gap-4 overflow-x-auto px-5 lg:mx-0 lg:px-0">
              {fresh.slice(0, 6).map(({ id, person }) => (
                <li key={id} className="w-28 shrink-0">
                  <Link href={`/messages/${id}`} className="group block">
                    <MemberPhoto photo={person.photo} sizes="112px" quiet className="aspect-[4/5]" />
                    <span className="mt-2 block truncate font-display text-[1.125rem] leading-tight">{person.name}</span>
                    <span className="type-small text-ornament-text underline decoration-transparent underline-offset-4 group-hover:decoration-current">
                      {t("matchesNew")}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="border-t border-line pt-5 text-muted">{t("matchesNone")}</p>
          )}
        </section>
      </div>

      <Account {...{ viewer, locale }} />
    </div>
  );
}

/** Four quiet columns for the things that need attention now and then. */
async function Account({ viewer, locale }: { viewer: Viewer; locale: Locale }) {
  const t = await getTranslations("app.home");
  const editor = await getTranslations("profile.editor");
  const plan = await getTranslations("vocabulary.plan");
  const format = regionalFormat(locale);
  const { done, total, missing } = completeness(await readDraft(viewer.userId), viewer.verified);
  const { membership, privacy } = await asMember(viewer.userId, async (tx) => ({
    membership: await readMembership(tx, viewer.userId),
    privacy: await tx.selectFrom("privacy_settings").select(["discoverable", "incognito"]).where("user_id", "=", viewer.userId).executeTakeFirst(),
  }));
  const [next] = missing;
  const column = "flex flex-col items-start border-t border-line pt-5";
  const link = "mt-auto inline-flex min-h-11 items-center pt-2 underline decoration-ink/30 underline-offset-4 hover:decoration-ink";

  return (
    <section aria-label={t("account")} className="mt-16 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:mt-24 lg:grid-cols-4">
      <div className={column}>
        <h2 className="flex items-center gap-3 font-medium">
          <Avatar photo={viewer.photo ? { ...viewer.photo, alt: "", access: "clear" } : null} name={viewer.displayName ?? ""} size="sm" />
          {t("profile.title")}
        </h2>
        {next ? (
          <>
            <p className="type-small mt-3 text-muted">{editor("completeness", { done, total })}</p>
            <span aria-hidden className="mt-2 flex w-full max-w-48 gap-1">
              {Array.from({ length: total }, (_, index) => (
                <span key={index} className={cn("h-0.5 grow", index < done ? "bg-ornament" : "bg-line-strong")} />
              ))}
            </span>
            <Link href={whereToFinish[next]} className={link}>{editor(`missing.${next}`)}</Link>
          </>
        ) : (
          <>
            <p className="type-small mt-3 text-muted">{t("profile.done")}</p>
            <Link href={`/members/${viewer.publicId}`} className={link}>{editor("preview")}</Link>
          </>
        )}
      </div>
      <div className={column}>
        <h2 className="flex min-h-9 items-center font-medium">{t("membership.title")}</h2>
        <p className="type-small mt-3 text-muted">
          {plan(viewer.plan)}
          {membership ? (
            <>
              <br />
              {t(membership.status === "cancelling" ? "membership.ends" : "membership.renews", {
                date: format.dateTime(membership.periodEnd, "day"),
              })}
            </>
          ) : (
            ` · ${t("membership.free")}`
          )}
        </p>
        <Link href="/settings/membership" className={link}>{t("membership.manage")}</Link>
      </div>
      <div className={column}>
        <h2 className="flex min-h-9 items-center font-medium">{t("privacy.title")}</h2>
        <p className="type-small mt-3 text-muted">
          {t(privacy?.incognito ? "privacy.incognito" : privacy?.discoverable ? "privacy.visible" : "privacy.hidden")}
        </p>
        <Link href="/settings/privacy" className={link}>{t("privacy.manage")}</Link>
      </div>
      <div className={column}>
        <h2 className="flex min-h-9 items-center font-medium">{t("safety.title")}</h2>
        <p className="type-small mt-3 text-muted">{t("safety.body")}</p>
        <Link href="/safety" className={link}>{t("safety.action")}</Link>
      </div>
    </section>
  );
}
