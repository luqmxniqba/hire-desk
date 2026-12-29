import "server-only";
import { z } from "zod";
import type { Locale } from "@/i18n/config";
import { helpArticles, searchArticles } from "@/server/content";
import type { Viewer } from "@/server/viewer";
import { ask } from "./client";
import { requireAssistance, writtenAs } from "./index";

export type SupportAnswer = {
  source: "model" | "rules";
  answer: string | null;
  articles: { slug: string; title: string; summary: string }[];
};

const schema = z.object({
  answered: z.boolean().describe("True only if the articles fully answer the question"),
  answer: z.string().describe("The answer, at most 90 words, or an empty string"),
  from: z.array(z.string()).describe("Names of the articles used"),
});

/**
 * Looks for an answer in our own help pages before somebody writes to us. It never replaces the
 * reply from a person: the message can be sent whatever comes back, and nothing is sent by itself.
 */
export async function answerFor(viewer: Viewer, locale: Locale, question: string): Promise<SupportAnswer> {
  const found = searchArticles(await helpArticles(locale), question).slice(0, 4);
  const articles = found.map(({ slug, title, summary }) => ({ slug, title, summary }));
  const rules: SupportAnswer = { source: "rules", answer: null, articles: articles.slice(0, 3) };
  if (found.length === 0) return rules;
  const allowed = await requireAssistance(viewer).then(() => true, () => false);
  if (!allowed) return rules;
  const written = await ask({
    instructions: [
      "You answer questions about Escarla, a dating service, using only the help articles provided.",
      `Write in ${writtenAs[locale]}, plainly and briefly.`,
      "If the articles don't fully answer the question, or it concerns someone's safety, a decision about an account, a complaint or a legal request, set answered to false and leave the answer empty: a person will reply.",
      "Never promise a refund, a decision or a date that the articles don't state.",
    ].join("\n"),
    content: `Question:\n${question}\n\n${found.map((article) => `Article "${article.slug}": ${article.title}\n${article.text}`).join("\n\n")}`,
    schema,
  });
  if (!written?.answered || !written.answer.trim()) return rules;
  const used = articles.filter(({ slug }) => written.from.includes(slug));
  return { source: "model", answer: written.answer.trim().slice(0, 1200), articles: used.length > 0 ? used : rules.articles };
}
