import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { getPathname, Link } from "@/i18n/navigation";
import type { HelpTopic } from "@/server/content";

type Card = { slug: string; title: string; summary: string; topic: HelpTopic };

/** A plain search form: it works before any script loads, and the address can be shared. */
export function HelpIndex({ query, results, topics }: { query: string; results: Card[] | null; topics: { topic: HelpTopic; articles: Card[] }[] }) {
  const t = useTranslations("site.help");
  const locale = useLocale();
  return (
    <>
      <form role="search" action={getPathname({ locale, href: "/help" })} className="flex max-w-2xl items-end gap-4">
        <Field label={t("search")} className="grow">
          <Input name="q" type="search" defaultValue={query} maxLength={120} autoComplete="off" />
        </Field>
        <Button type="submit" variant="outline">
          {t("searchAction")}
        </Button>
      </form>
      {results ? (
        <section aria-live="polite" className="mt-14 max-w-3xl">
          {results.length > 0 ? (
            <Articles articles={results} />
          ) : (
            <p className="type-lead text-ink-soft">{t("none")}</p>
          )}
        </section>
      ) : null}
      <div className="mt-20 grid gap-x-8 gap-y-16 sm:grid-cols-2 lg:grid-cols-3">
        {topics.map(({ topic, articles }) => (
          <section key={topic}>
            <h2 className="type-heading">{t(`topics.${topic}`)}</h2>
            <Articles articles={articles} className="mt-5" />
          </section>
        ))}
      </div>
    </>
  );
}

function Articles({ articles, className }: { articles: Card[]; className?: string }) {
  return (
    <ul className={`border-t border-line ${className ?? ""}`}>
      {articles.map(({ slug, title, summary }) => (
        <li key={slug} className="border-b border-line">
          <Link href={`/help/${slug}`} className="group block py-4">
            <span className="block font-medium decoration-ornament underline-offset-4 group-hover:underline">{title}</span>
            <span className="type-small text-muted">{summary}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
