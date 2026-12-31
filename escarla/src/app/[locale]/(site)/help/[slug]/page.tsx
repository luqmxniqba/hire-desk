import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Markdown } from "@/components/markdown";
import { PageHead } from "@/components/site/page-head";
import { ButtonLink } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { publicMetadata } from "@/lib/seo";
import { helpArticles } from "@/server/content";

async function find(slug: string) {
  const articles = await helpArticles(await getLocale());
  const article = articles.find((candidate) => candidate.slug === slug);
  return article ? { article, related: articles.filter((other) => other.topic === article.topic && other.slug !== slug) } : null;
}

export async function generateMetadata({ params }: PageProps<"/[locale]/help/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const found = await find(slug);
  if (!found) return {};
  return publicMetadata({ locale: await getLocale(), path: `/help/${slug}`, title: found.article.title, description: found.article.summary });
}

export default async function HelpArticlePage({ params }: PageProps<"/[locale]/help/[slug]">) {
  const { slug } = await params;
  const found = await find(slug);
  if (!found) notFound();
  const t = await getTranslations("site.help");
  return (
    <>
      <PageHead title={found.article.title} lead={found.article.summary} className="pb-10 lg:pb-14" />
      <div className="page-width page-gutter grid gap-x-8 gap-y-20 pb-32 lg:grid-cols-12">
        <article className="min-w-0 lg:col-span-7">
          <Markdown blocks={found.article.blocks} />
        </article>
        <aside className="lg:col-span-4 lg:col-start-9">
          <h2 className="type-title">{t(`topics.${found.article.topic}`)}</h2>
          <ul className="mt-4 border-t border-line">
            {found.related.map((article) => (
              <li key={article.slug} className="border-b border-line">
                <Link href={`/help/${article.slug}`} className="block py-3.5 decoration-ornament underline-offset-4 hover:underline">
                  {article.title}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-wrap gap-x-8 gap-y-2">
            <ButtonLink href="/help" variant="quiet">
              {t("back")}
            </ButtonLink>
            <ButtonLink href="/contact" variant="quiet">
              {t("contact")}
            </ButtonLink>
          </div>
        </aside>
      </div>
    </>
  );
}
