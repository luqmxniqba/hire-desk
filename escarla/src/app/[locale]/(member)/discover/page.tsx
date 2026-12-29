import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { StatusNotice } from "@/components/app/status-notice";
import { ButtonLink } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { introductions, narrow } from "@/features/discovery/data";
import { FilterPanel } from "@/features/discovery/filter-panel";
import { countFilters, readFilters, type SearchParams } from "@/features/discovery/filters";
import { Gallery } from "@/features/discovery/gallery";
import { OneAtATime } from "@/features/discovery/one";
import { ViewSwitch } from "@/features/discovery/view-switch";
import { privateMetadata } from "@/lib/seo";
import { requireViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("discover");
  return { ...privateMetadata, title: t("title") };
}

/** An opening spread and four rows of three. */
const pageSize = 13;

/** The same address with one thing changed, so filters, layout and position never fight each other. */
function address(params: SearchParams, change: Record<string, string | null>): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (name in change) continue;
    for (const entry of [value ?? []].flat()) query.append(name, entry);
  }
  for (const [name, value] of Object.entries(change)) if (value !== null) query.set(name, value);
  return query.size > 0 ? `/discover?${query}` : "/discover";
}

export default async function DiscoverPage({ searchParams }: PageProps<"/[locale]/discover">) {
  const viewer = await requireViewer();
  const locale = await getLocale();
  const t = await getTranslations("discover");
  const params = await searchParams;
  const detailed = viewer.entitlements.advanced_filters;
  const filters = readFilters(params, detailed);
  const { people, waiting, regions, ages, interests } = await introductions(viewer, locale);
  const chosen = narrow(people, filters);
  const view = params.view === "one" ? "one" : "gallery";
  const filtered = countFilters(filters) > 0;
  const tomorrow = waiting - people.length;

  const panel = <FilterPanel {...{ filters, regions, ages, detailed, view }} mine={interests} />;
  const gallery = address(params, { view: null });

  const limited = viewer.status === "restricted";
  const nobody = limited ? (
    <Empty title={t("empty.limited.title")}>{t("empty.limited.body")}</Empty>
  ) : filtered ? (
    <Empty title={t("empty.filtered.title")} action={<ButtonLink href={view === "one" ? "/discover?view=one" : "/discover"}>{t("empty.filtered.action")}</ButtonLink>}>
      {t("empty.filtered.body")}
    </Empty>
  ) : tomorrow > 0 ? (
    <Empty title={t("empty.tomorrow.title")} action={<ButtonLink href="/settings/membership" variant="outline">{t("empty.tomorrow.action")}</ButtonLink>}>
      {t("empty.tomorrow.body", { limit: viewer.entitlements.daily_introductions ?? 0, waiting: tomorrow })}
    </Empty>
  ) : (
    <Empty title={t("empty.none.title")} action={<ButtonLink href="/profile/edit/identity" variant="outline">{t("empty.none.action")}</ButtonLink>}>
      {t("empty.none.body")}
    </Empty>
  );

  if (view === "one" && chosen.length > 0) {
    return (
      <>
        <h1 className="sr-only">{t("title")}</h1>
        <OneAtATime
          // Filters change who is here, so the pages start again from the first.
          key={JSON.stringify(filters)}
          people={chosen}
          back={gallery}
          tools={panel}
          end={
            filtered || tomorrow > 0 ? nobody : (
              <Empty title={t("empty.end")} action={<ButtonLink href={gallery} variant="outline">{t("view.gallery")}</ButtonLink>} />
            )
          }
        />
      </>
    );
  }

  const show = Math.max(pageSize, Number([params.show].flat()[0]) || 0);
  return (
    <div className="page-width page-gutter w-full pt-8 pb-20 lg:pt-14 lg:pb-32">
      <StatusNotice viewer={viewer} className="mb-10" />
      <header className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-5 lg:mb-14">
        <div>
          <h1 className="type-display">{t("title")}</h1>
          {limited ? null : <p className="figures-tabular mt-1.5 text-muted">{t("people", { count: chosen.length })}</p>}
        </div>
        {limited ? null : (
          <div className="flex items-center gap-3">
            <ViewSwitch current="gallery" hrefs={{ gallery, one: address(params, { view: "one", show: null }) }} />
            {panel}
          </div>
        )}
      </header>
      {chosen.length > 0 ? (
        <>
          <Gallery people={chosen.slice(0, show)} />
          <div className="mt-20 border-t border-line pt-10">
            {chosen.length > show ? (
              <ButtonLink href={address(params, { show: String(show + pageSize - 1) })} scroll={false} variant="outline">
                {t("more")}
              </ButtonLink>
            ) : tomorrow > 0 && !filtered ? (
              nobody
            ) : (
              <p className="text-muted">{t("empty.end")}</p>
            )}
          </div>
        </>
      ) : (
        nobody
      )}
    </div>
  );
}
