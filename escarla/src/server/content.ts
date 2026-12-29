import "server-only";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import type { Locale } from "@/i18n/config";
import { parseMarkdown, plainText, slugify, type Block } from "@/lib/markdown";

/**
 * Legal documents and help articles are Markdown files under content/<kind>/<locale>/, so a lawyer
 * or a support lead can change them without touching code.
 */

export const legalDocuments = ["terms", "privacy", "community", "cookies", "subscriptions", "reporting"] as const;
export type LegalDocument = (typeof legalDocuments)[number];
export const isLegalDocument = (value: string): value is LegalDocument =>
  (legalDocuments as readonly string[]).includes(value);

const folder = path.join(process.cwd(), "content");
const read = cache(async (file: string) => parseMarkdown(await readFile(path.join(folder, file), "utf8")));

export async function legalDocument(locale: Locale, name: LegalDocument) {
  const { data, blocks } = await read(`legal/${locale}/${name}.md`);
  return { name, title: data.title ?? name, summary: data.summary ?? "", updated: data.updated ?? "", blocks };
}

export const helpTopics = ["start", "privacy", "membership", "safety", "account"] as const;
export type HelpTopic = (typeof helpTopics)[number];
export type HelpArticle = {
  slug: string;
  title: string;
  summary: string;
  topic: HelpTopic;
  order: number;
  keywords: string[];
  blocks: Block[];
  text: string;
};

export const helpArticles = cache(async (locale: Locale): Promise<HelpArticle[]> => {
  const files = (await readdir(path.join(folder, "help", locale))).filter((name) => name.endsWith(".md"));
  const articles = await Promise.all(
    files.map(async (file) => {
      const { data, blocks } = await read(`help/${locale}/${file}`);
      return {
        slug: file.slice(0, -3),
        title: data.title ?? file,
        summary: data.summary ?? "",
        topic: (data.topic ?? "start") as HelpTopic,
        order: Number(data.order ?? 0),
        keywords: (data.keywords ?? "").split(/[\s,]+/).filter(Boolean),
        blocks,
        text: plainText(blocks),
      };
    }),
  );
  return articles.sort((a, b) => helpTopics.indexOf(a.topic) - helpTopics.indexOf(b.topic) || a.order - b.order);
});

/** Words too common to tell one article from another. */
const common = new Set(
  "a an and are can do does for how i in is it my of on or the to what when where why with you your como con cuando de del donde el en es la las lo los mi me no para por que se si su tu un una y".split(" "),
);

/** Plain word matching, weighted by where the word appears. No model, no network, no log of the question. */
export function searchArticles(articles: HelpArticle[], query: string): HelpArticle[] {
  const words = slugify(query)
    .split("-")
    .filter((word) => word.length > 1 && !common.has(word));
  if (words.length === 0) return [];
  return articles
    .map((article) => {
      const fields: [string, number][] = [
        [slugify(article.title), 6],
        [slugify(article.keywords.join(" ")), 5],
        [slugify(article.summary), 3],
        [slugify(article.text), 1],
      ];
      let score = 0;
      for (const word of words) {
        // Compare on the first letters, so "cancelling" finds "cancel" and "fotos" finds "fotografías".
        const stem = word.length > 5 ? word.slice(0, 5) : word;
        for (const [text, weight] of fields) {
          if (text.split("-").some((candidate) => candidate === word || (stem.length > 3 && candidate.startsWith(stem)))) score += weight;
        }
      }
      return { article, score };
    })
    .filter(({ score }) => score >= 3)
    .sort((a, b) => b.score - a.score)
    .map(({ article }) => article);
}
