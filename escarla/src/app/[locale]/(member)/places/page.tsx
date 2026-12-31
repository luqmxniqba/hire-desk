import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { ButtonLink } from "@/components/ui/button";
import { Coming } from "@/components/ui/coming";
import { Empty } from "@/components/ui/empty";
import { Avatar } from "@/components/ui/member-photo";
import { readProfile } from "@/features/discovery/profile-data";
import { conversations } from "@/features/messages/conversations";
import { ideasFor } from "@/features/places/ideas";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { privateMetadata } from "@/lib/seo";
import { asMember } from "@/server/db";
import { requireViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.places");
  return { ...privateMetadata, title: t("title") };
}

/** Part of Elite: where two people might meet, from what they both like. */
export default async function PlacesPage({ searchParams }: PageProps<"/[locale]/places">) {
  const viewer = await requireViewer();
  const locale = await getLocale();
  const t = await getTranslations("app.places");
  const v = await getTranslations("vocabulary.interest");
  const n = await getTranslations("membership");
  const p = await getTranslations("vocabulary.plan");
  if (!viewer.entitlements.places) {
    return (
      <div className="page-width page-gutter w-full pt-8 lg:pt-14">
        <Empty
          title={t("upgradeTitle")}
          action={<ButtonLink href="/settings/membership/elite" variant="outline">{n("choose", { plan: p("elite") })}</ButtonLink>}
        >
          {t("upgradeBody")}
        </Empty>
      </div>
    );
  }
  const query = await searchParams;
  const people = (await conversations(viewer, locale)).filter((entry) => !entry.archived).slice(0, 12);
  const chosen = people.find((entry) => entry.person.id === query.with) ?? people[0];
  const profile = chosen ? await readProfile(viewer, locale, chosen.person.id) : null;
  const mine = await asMember(viewer.userId, (tx) => tx.selectFrom("profiles").select("interests").where("user_id", "=", viewer.userId).executeTakeFirst());
  const shared = profile ? profile.interests.filter((interest) => mine?.interests.includes(interest)) : [];

  return (
    <div className="page-width page-gutter w-full pt-8 pb-20 lg:pt-14 lg:pb-32">
      <header className="max-w-2xl">
        <h1 className="type-display">{t("title")}</h1>
        <p className="type-lead mt-4 text-ink-soft">{t("lead")}</p>
      </header>
      {people.length === 0 ? (
        <p className="mt-10 max-w-prose text-muted">{t("none")}</p>
      ) : (
        <nav aria-label={t("with")} className="mt-10 lg:mt-12">
          <p className="type-small mb-4 text-muted">{t("with")}</p>
          <ul className="scrollbar-none -mx-5 flex gap-5 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
            {people.map(({ id, person }) => {
              const current = person.id === chosen?.person.id;
              return (
                <li key={id}>
                  <Link
                    href={{ pathname: "/places", query: { with: person.id } }}
                    replace
                    scroll={false}
                    aria-current={current ? "true" : undefined}
                    className="grid w-18 justify-items-center gap-2"
                  >
                    <span className={cn("relative rounded-full p-0.5 ring-1 transition-shadow", current ? "ring-2 ring-accent" : "ring-transparent")}>
                      <Avatar photo={person.photo} name={person.name} size="lg" />
                      <Coming className="inset-0 rounded-full bg-transparent ring-2 ring-accent/50" />
                    </span>
                    <span className={cn("type-small max-w-full truncate", current ? "font-medium" : "text-muted")}>{person.name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      <ol className="mt-12 grid gap-x-12 sm:grid-cols-2 lg:mt-16 lg:grid-cols-3">
        {ideasFor(shared).map(({ idea, because }) => (
          <li key={idea} className="flex flex-col border-t border-line-strong pt-6 pb-12">
            <h2 className="type-heading">{t(`ideas.${idea}.title`)}</h2>
            <p className="mt-3 text-ink-soft">{t(`ideas.${idea}.body`)}</p>
            {because ? <p className="type-small mt-3 text-ornament-text">{t("because", { interest: v(because) })}</p> : null}
            {chosen ? (
              <p className="mt-5">
                <Link
                  href={{ pathname: `/messages/${chosen.id}`, query: { idea } }}
                  className="tap-target underline decoration-ink/30 underline-offset-4 hover:decoration-ink"
                >
                  {t("share", { name: chosen.person.name })}
                </Link>
              </p>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
