import { MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { ButtonLink } from "@/components/ui/button";
import { Coming } from "@/components/ui/coming";
import { Empty } from "@/components/ui/empty";
import { TimeAgo } from "@/components/ui/time-ago";
import { admirers, likedPeople, savedPeople } from "@/features/connections/data";
import { CardMenu, LikeBack, Listed, TakeBack, type List } from "@/features/connections/listed";
import { Portrait } from "@/features/connections/portrait";
import { conversations } from "@/features/messages/conversations";
import type { Locale } from "@/i18n/config";
import { regionalFormat } from "@/i18n/format";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { privateMetadata } from "@/lib/seo";
import { typeset } from "@/lib/typography";
import { requireViewer, type Viewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("connections");
  return { ...privateMetadata, title: t("title") };
}

const lists = ["connected", "likes", "saved", "sent"] as const satisfies readonly List[];
const grid = "grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 sm:gap-x-8 lg:grid-cols-4 lg:gap-x-10 lg:gap-y-16";

export default async function ConnectionsPage({ searchParams }: PageProps<"/[locale]/connections">) {
  const viewer = await requireViewer();
  const locale = await getLocale();
  const t = await getTranslations("connections");
  const wanted = [(await searchParams).list].flat()[0];
  const list = lists.find((name) => name === wanted) ?? "connected";
  const waiting = (await admirers(viewer)).count;

  return (
    <div className="page-width page-gutter w-full pt-8 pb-20 lg:pt-14 lg:pb-32">
      <h1 className="type-display">{t("title")}</h1>
      <nav aria-label={t("lists.label")} className="scrollbar-none -mx-5 mt-6 overflow-x-auto border-b border-line px-5 sm:mx-0 sm:px-0 lg:mt-9">
        <ul className="flex min-w-max gap-7 lg:gap-10">
          {lists.map((name) => (
            <li key={name}>
              <Link
                href={name === "connected" ? "/connections" : `/connections?list=${name}`}
                scroll={false}
                aria-current={name === list ? "page" : undefined}
                className={cn(
                  "relative flex h-12 items-center gap-1.5 border-b-2 whitespace-nowrap transition-colors",
                  name === list ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink",
                )}
              >
                {t(`lists.${name}`)}
                {name === "likes" && waiting > 0 ? <span className="figures-tabular type-small text-ornament-text">{waiting}</span> : null}
                <Coming className="inset-x-0 -bottom-0.5 h-0.5" />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mt-8 lg:mt-14">
        {list === "connected" ? <Connected {...{ viewer, locale }} /> : null}
        {list === "likes" ? <Likes {...{ viewer }} /> : null}
        {list === "saved" ? <Saved {...{ viewer, locale }} /> : null}
        {list === "sent" ? <Sent {...{ viewer, locale }} /> : null}
      </div>
    </div>
  );
}

async function Nobody({ list, href }: { list: List; href: string }) {
  const t = await getTranslations(`connections.empty.${list}`);
  return (
    <Empty title={t("title")} action={<ButtonLink href={href} variant="outline">{t("action")}</ButtonLink>} className="py-8 sm:py-12">
      {t("body")}
    </Empty>
  );
}

type Props = { viewer: Viewer; locale: Locale };

async function Connected({ viewer, locale }: Props) {
  const t = await getTranslations("connections");
  const format = regionalFormat(locale);
  const people = await conversations(viewer, locale);
  if (people.length === 0) return <Nobody list="connected" href="/discover" />;
  return (
    <ul className={grid}>
      {people.map(({ id, person, matchedAt, last, archived }) => (
        <Listed key={id} id={person.id} list="connected">
          <Portrait
            person={person}
            line={archived ? t("archived") : t("since", { date: format.dateTime(matchedAt, "short") })}
            menu={<CardMenu person={person} list="connected" />}
          >
            <ButtonLink href={`/messages/${id}`} size="sm" variant={last ? "outline" : "primary"} className="max-w-full max-sm:w-full max-sm:px-2">
              <MessageCircle aria-hidden strokeWidth={1.5} className="max-sm:hidden" />
              {last ? t("open") : t("hello")}
              <span className="sr-only">: {person.name}</span>
            </ButtonLink>
          </Portrait>
        </Listed>
      ))}
    </ul>
  );
}

async function Likes({ viewer }: { viewer: Viewer }) {
  const t = await getTranslations("connections");
  const { count, people, veils } = await admirers(viewer);
  if (count === 0) return <Nobody list="likes" href="/profile" />;
  if (!viewer.entitlements.see_incoming_likes) {
    return (
      <div className="grid gap-10 lg:grid-cols-12 lg:items-center lg:gap-16">
        <ul aria-hidden className="grid grid-cols-3 gap-3 lg:col-span-6 lg:gap-4">
          {veils.slice(0, 6).map((veil, index) => (
            <li
              key={index}
              data-tone="wine"
              className={cn("veil-surface aspect-[4/5]", index % 3 === 1 && "mt-6")}
              style={{ "--veil-image": veil ? `url("${veil}")` : "none" } as React.CSSProperties}
            />
          ))}
        </ul>
        <div className="lg:col-span-5 lg:col-start-8">
          <h2 className="type-heading">{t("locked.title", { count })}</h2>
          <p className="mt-4 max-w-prose text-ink-soft">{t("locked.body")}</p>
          <div className="mt-8 flex flex-wrap gap-x-6 gap-y-3">
            <ButtonLink href="/discover">{t("locked.discover")}</ButtonLink>
            <ButtonLink href="/settings/membership" variant="quiet">{t("locked.action")}</ButtonLink>
          </div>
        </div>
      </div>
    );
  }
  return (
    <ul className={grid}>
      {people.map(({ person, note, at }) => (
        <Listed key={person.id} id={person.id} list="likes">
          <Portrait
            person={person}
            line={
              <>
                <TimeAgo at={at} />
                {note ? (
                  <span className="mt-2 block text-ink">
                    <span className="sr-only">{t("note")}: </span>
                    <span className="font-display text-[1.125rem] leading-snug italic">{typeset(note)}</span>
                  </span>
                ) : null}
              </>
            }
            menu={<CardMenu person={person} list="likes" />}
          >
            <LikeBack person={person} />
          </Portrait>
        </Listed>
      ))}
    </ul>
  );
}

async function Saved({ viewer, locale }: Props) {
  const t = await getTranslations("connections");
  const format = regionalFormat(locale);
  const people = await savedPeople(viewer, locale);
  if (people.length === 0) return <Nobody list="saved" href="/discover" />;
  return (
    <ul className={grid}>
      {people.map(({ person, at }) => (
        <Listed key={person.id} id={person.id} list="saved">
          <Portrait person={person} line={t("savedOn", { date: format.dateTime(at, "short") })} menu={<CardMenu person={person} list="saved" />} />
        </Listed>
      ))}
    </ul>
  );
}

async function Sent({ viewer, locale }: Props) {
  const t = await getTranslations("connections");
  const format = regionalFormat(locale);
  const people = await likedPeople(viewer, locale);
  if (people.length === 0) return <Nobody list="sent" href="/discover" />;
  return (
    <>
      <p className="-mt-2 mb-8 max-w-prose text-muted lg:mb-12">{t("waiting")}</p>
      <ul className={grid}>
        {people.map(({ person, at }) => (
          <Listed key={person.id} id={person.id} list="sent">
            <Portrait person={person} line={t("likedOn", { date: format.dateTime(at, "short") })} menu={<CardMenu person={person} list="sent" />}>
              <TakeBack person={person} />
            </Portrait>
          </Listed>
        ))}
      </ul>
    </>
  );
}
