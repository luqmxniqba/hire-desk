import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Fragment, type ReactNode } from "react";
import { Markdown } from "@/components/markdown";
import { PageHead } from "@/components/site/page-head";
import { Notice } from "@/components/ui/notice";
import { regions, type Region } from "@/i18n/config";
import { regionalFormat } from "@/i18n/format";
import { Link } from "@/i18n/navigation";
import { company, companyFacts } from "@/lib/company";
import { publicMetadata } from "@/lib/seo";
import { spanOf } from "@/lib/span";
import { isLegalDocument, legalDocument, legalDocuments } from "@/server/content";
import { policyFacts } from "@/server/policy";

export async function generateMetadata({ params }: PageProps<"/[locale]/legal/[document]">): Promise<Metadata> {
  const { document } = await params;
  if (!isLegalDocument(document)) return {};
  const locale = await getLocale();
  const { title, summary } = await legalDocument(locale, document);
  return publicMetadata({ locale, path: `/legal/${document}`, title, description: summary });
}

export default async function LegalPage({ params }: PageProps<"/[locale]/legal/[document]">) {
  const { document } = await params;
  if (!isLegalDocument(document)) notFound();
  const locale = await getLocale();
  const t = await getTranslations("site.legal");
  const [current, all, facts] = await Promise.all([
    legalDocument(locale, document),
    Promise.all(legalDocuments.map((name) => legalDocument(locale, name))),
    policyFacts(),
  ]);

  const tokens: Record<string, ReactNode> = {
    response_emergency: t("hours", { count: facts.responseHours.emergency }),
    response_urgent: t("hours", { count: facts.responseHours.urgent }),
    response_routine: t("hours", { count: facts.responseHours.routine }),
    removal: t("hours", { count: facts.removalHours.down }),
    removal_again: t("hours", { count: facts.removalHours.again }),
    authority: Object.values<Region>(regions).filter((region) => region.open).map(({ authority }, index) => (
      <Fragment key={authority.name}>
        {index > 0 ? ", " : null}
        <a href={authority.url} rel="noopener noreferrer">{authority.name}</a>
      </Fragment>
    )),
    retention: (
      <div className="prose-table">
        <table>
          <thead>
            <tr>
              <th scope="col">{t("retention.what")}</th>
              <th scope="col">{t("retention.long")}</th>
            </tr>
          </thead>
          <tbody>
            {facts.retention.map(({ key, days }) => (
              <tr key={key}>
                <td>{t(`retention.items.${key}`)}</td>
                <td>{t(spanOf(days).unit, { count: spanOf(days).count })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ),
  };
  // A fact nobody has supplied yet shows as a gap on the page, not as an invented value.
  for (const fact of companyFacts) {
    tokens[fact] = company[fact] ?? <mark className="-mx-0.5 bg-caution-soft px-0.5 text-ink">[{t(`missing.${fact}`)}]</mark>;
  }

  const headings = current.blocks.filter((block) => block.type === "heading" && block.level === 2);
  return (
    <>
      <PageHead title={current.title} lead={current.summary}>
        <p className="type-small mt-6 text-muted">{t("updated", { date: regionalFormat(locale).dateTime(new Date(current.updated), "day") })}</p>
      </PageHead>
      <div className="page-width page-gutter grid gap-x-8 gap-y-14 pb-32 lg:grid-cols-12">
        <aside className="lg:col-span-3">
          <div className="grid gap-10 lg:sticky lg:top-32">
            <nav aria-label={t("contents")}>
              <h2 className="type-small text-muted">{t("contents")}</h2>
              <ul className="mt-2 grid type-small">
                {headings.map((block) =>
                  block.type === "heading" ? (
                    <li key={block.id}>
                      <a href={`#${block.id}`} className="block py-1.5 underline-offset-4 hover:underline">
                        {block.text}
                      </a>
                    </li>
                  ) : null,
                )}
              </ul>
            </nav>
          </div>
        </aside>
        <div className="min-w-0 lg:col-span-8 lg:col-start-5">
          <Notice tone="caution" title={t("draftTitle")} className="mb-12 max-w-[44rem]">
            {t("draftBody")}
          </Notice>
          <Markdown blocks={current.blocks} tokens={tokens} />
          <nav aria-label={t("documents")} className="mt-20 max-w-[44rem] border-t border-line-strong pt-8">
            <h2 className="type-title">{t("documents")}</h2>
            <ul className="mt-4 grid gap-x-8 sm:grid-cols-2">
              {all
                .filter(({ name }) => name !== document)
                .map(({ name, title }) => (
                  <li key={name}>
                    <Link href={`/legal/${name}`} className="inline-block py-2 underline decoration-ornament underline-offset-4">
                      {title}
                    </Link>
                  </li>
                ))}
            </ul>
          </nav>
        </div>
      </div>
    </>
  );
}
