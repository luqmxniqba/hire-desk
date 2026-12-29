import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { HelpIndex } from "@/components/site/help-index";
import { PageHead } from "@/components/site/page-head";
import { ButtonLink } from "@/components/ui/button";
import { publicMetadata } from "@/lib/seo";
import { helpArticles, helpTopics, searchArticles } from "@/server/content";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("site.help");
  return publicMetadata({ locale: await getLocale(), path: "/help", title: t("title"), description: t("lead") });
}

export default async function HelpPage({ searchParams }: PageProps<"/[locale]/help">) {
  const t = await getTranslations("site.help");
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.slice(0, 120) : "";
  const articles = await helpArticles(await getLocale());
  const found = query ? searchArticles(articles, query) : null;
  const card = ({ slug, title, summary, topic }: (typeof articles)[number]) => ({ slug, title, summary, topic });
  return (
    <>
      <PageHead title={t("title")} lead={t("lead")} />
      <div className="page-width page-gutter pb-32">
        <HelpIndex
          query={query}
          results={found?.map(card) ?? null}
          topics={helpTopics.map((topic) => ({ topic, articles: articles.filter((article) => article.topic === topic).map(card) }))}
        />
        <div className="mt-24 flex flex-wrap items-center justify-between gap-6 border-t border-line-strong pt-8">
          <p className="type-title">{t("still")}</p>
          <ButtonLink href="/contact" variant="outline">
            {t("contact")}
          </ButtonLink>
        </div>
      </div>
    </>
  );
}
