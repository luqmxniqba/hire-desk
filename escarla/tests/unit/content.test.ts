import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { locales } from "@/i18n/config";
import { companyFacts } from "@/lib/company";
import { parseInline, parseMarkdown, plainText, slugify, type Block, type Inline } from "@/lib/markdown";
import { helpArticles, helpTopics, legalDocuments, searchArticles } from "@/server/content";

const content = path.join(process.cwd(), "content");
const known = new Set<string>([...companyFacts, "retention", "response_emergency", "response_urgent", "response_routine", "removal", "removal_again", "authority"]);

const inlines = (blocks: Block[]): Inline[] => {
  const deep = (nodes: Inline[]): Inline[] => nodes.flatMap((node) => ("children" in node ? [node, ...deep(node.children)] : [node]));
  return blocks.flatMap((block) => {
    if (block.type === "paragraph") return deep(block.children);
    if (block.type === "list") return block.items.flatMap(deep);
    if (block.type === "table") return [block.head, ...block.rows].flat().flatMap(deep);
    if (block.type === "block-token") return [{ type: "token", name: block.name } as const];
    return [];
  });
};

describe("the document parser", () => {
  it("reads front matter, headings, lists, tables and links", () => {
    const { data, blocks } = parseMarkdown(
      "---\ntitle: A title: with a colon\n---\n\n## Your rights\n\nYou can:\n\n- **ask** for a copy\n- [write](/contact)\n\n| A | B |\n| --- | --- |\n| 1 | {{company}} |\n\n{{retention}}\n",
    );
    expect(data.title).toBe("A title: with a colon");
    expect(blocks.map((block) => block.type)).toEqual(["heading", "paragraph", "list", "table", "block-token"]);
    expect(blocks[0]).toMatchObject({ id: "your-rights", level: 2 });
    expect(blocks[3]).toMatchObject({ rows: [[[{ type: "text", text: "1" }], [{ type: "token", name: "company" }]]] });
  });

  it("drops addresses that are not web pages, and keeps their words", () => {
    expect(parseInline("[tap](javascript:alert(1))")).not.toContainEqual(expect.objectContaining({ type: "link" }));
    expect(parseInline("[a](//evil.example) [b](http://plain.example)").some((node) => node.type === "link")).toBe(false);
    expect(parseInline("<b>hello</b>")).toEqual([{ type: "text", text: "<b>hello</b>" }]);
  });

  it("makes anchors from accented headings", () => {
    expect(slugify("Quién puede unirse")).toBe("quien-puede-unirse");
  });
});

describe("published documents", () => {
  for (const kind of ["legal", "help"]) {
    const files = readdirSync(path.join(content, kind, "en")).sort();
    for (const locale of locales) {
      it(`${kind} documents exist in ${locale}`, () => {
        expect(readdirSync(path.join(content, kind, locale)).sort()).toEqual(files);
      });
      it(`${kind} documents in ${locale} are complete, typeset and point somewhere real`, () => {
        const pages = new Set(["/contact", "/safety", "/membership", "/help"]);
        for (const name of legalDocuments) pages.add(`/legal/${name}`);
        for (const name of readdirSync(path.join(content, "help", "en"))) pages.add(`/help/${name.slice(0, -3)}`);
        for (const file of files) {
          const source = readFileSync(path.join(content, kind, locale, file), "utf8");
          const { data, blocks } = parseMarkdown(source);
          expect(data.title, file).toBeTruthy();
          expect(data.summary, file).toBeTruthy();
          expect(source, `${file} has straight quotation marks`).not.toMatch(/['"]/);
          for (const node of inlines(blocks)) {
            if (node.type === "token") expect(known, `${file}: ${node.name}`).toContain(node.name);
            if (node.type === "link" && node.href.startsWith("/")) {
              expect(pages, `${file}: ${node.href}`).toContain(node.href.split(/[#?]/)[0]);
            }
          }
          expect(plainText(blocks).length, file).toBeGreaterThan(200);
        }
      });
    }
    it(`${kind} documents have the same shape in every language`, () => {
      for (const file of files) {
        const [first, ...others] = locales.map((locale) =>
          parseMarkdown(readFileSync(path.join(content, kind, locale, file), "utf8")).blocks.map((block) => block.type).join(" "),
        );
        for (const other of others) expect(other, file).toBe(first);
      }
    });
  }
});

describe("help search", () => {
  it("finds the obvious article in each language", async () => {
    const english = await helpArticles("en");
    const spanish = await helpArticles("es");
    expect(searchArticles(english, "How do I cancel my membership?")[0]?.slug).toBe("cancel-membership");
    expect(searchArticles(english, "someone asked me for money")[0]?.slug).toBe("spotting-scams");
    expect(searchArticles(english, "delete account")[0]?.slug).toBe("pause-or-delete");
    expect(searchArticles(english, "forgot password")[0]?.slug).toBe("sign-in-problems");
    expect(searchArticles(spanish, "cancelar la suscripción")[0]?.slug).toBe("cancel-membership");
    expect(searchArticles(spanish, "fotos")[0]?.slug).toBe("photographs");
  });

  it("returns nothing for nothing", async () => {
    const articles = await helpArticles("en");
    expect(searchArticles(articles, "")).toEqual([]);
    expect(searchArticles(articles, "the of and")).toEqual([]);
    expect(searchArticles(articles, "zzzzqq")).toEqual([]);
  });

  it("files every article under a topic that exists", async () => {
    for (const locale of locales) {
      for (const article of await helpArticles(locale)) expect(helpTopics).toContain(article.topic);
    }
  });
});
