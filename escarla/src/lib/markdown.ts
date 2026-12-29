/**
 * The small part of Markdown our documents use: headings, paragraphs, lists, tables, bold and
 * links. It produces data, never HTML, so a document cannot inject markup into a page.
 */
export type Inline =
  | { type: "text"; text: string }
  | { type: "strong"; children: Inline[] }
  | { type: "link"; href: string; children: Inline[] }
  | { type: "token"; name: string };

export type Block =
  | { type: "heading"; level: 2 | 3; id: string; text: string }
  | { type: "paragraph"; children: Inline[] }
  | { type: "list"; ordered: boolean; items: Inline[][] }
  | { type: "table"; head: Inline[][]; rows: Inline[][][] }
  | { type: "block-token"; name: string };

export type MarkdownDocument = { data: Record<string, string>; blocks: Block[] };

export const slugify = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Web addresses and paths on this site. Anything else, "javascript:" included, is dropped. */
const safeAddress = (href: string) => (/^(https:\/\/|\/(?!\/)|#)/.test(href) ? href : null);

export function parseInline(source: string): Inline[] {
  const result: Inline[] = [];
  const pattern = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)|\{\{([a-z_]+)\}\}/g;
  let position = 0;
  for (const match of source.matchAll(pattern)) {
    if (match.index > position) result.push({ type: "text", text: source.slice(position, match.index) });
    const [whole, strong, label, href, token] = match;
    if (strong !== undefined) result.push({ type: "strong", children: parseInline(strong) });
    else if (label !== undefined && href !== undefined) {
      const address = safeAddress(href);
      const children = parseInline(label);
      if (address) result.push({ type: "link", href: address, children });
      else result.push(...children);
    } else if (token !== undefined) result.push({ type: "token", name: token });
    position = match.index + whole.length;
  }
  if (position < source.length) result.push({ type: "text", text: source.slice(position) });
  return result;
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => parseInline(cell.trim()));

export function parseMarkdown(source: string): MarkdownDocument {
  const data: Record<string, string> = {};
  let body = source.replace(/\r\n/g, "\n");
  const front = /^---\n([\s\S]*?)\n---\n/.exec(body);
  if (front) {
    body = body.slice(front[0].length);
    for (const line of front[1]!.split("\n")) {
      const colon = line.indexOf(":");
      if (colon > 0) data[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
    }
  }

  const blocks: Block[] = [];
  for (const chunk of body.trim().split(/\n{2,}/)) {
    const lines = chunk.split("\n").map((line) => line.trimEnd());
    const first = lines[0] ?? "";
    const heading = /^(#{2,3}) (.+)$/.exec(first);
    if (heading) {
      const text = heading[2]!;
      blocks.push({ type: "heading", level: heading[1]!.length as 2 | 3, id: slugify(text), text });
      const rest = lines.slice(1).join(" ").trim();
      if (rest) blocks.push({ type: "paragraph", children: parseInline(rest) });
      continue;
    }
    const lone = /^\{\{([a-z_]+)\}\}$/.exec(chunk.trim());
    if (lone) {
      blocks.push({ type: "block-token", name: lone[1]! });
      continue;
    }
    if (first.startsWith("|") && /^\|[\s|:-]+\|$/.test(lines[1] ?? "")) {
      blocks.push({ type: "table", head: cells(first), rows: lines.slice(2).map(cells) });
      continue;
    }
    // A list may follow its introduction without a blank line between them.
    const start = lines.findIndex((line) => /^(- |\d+\. )/.test(line));
    if (start >= 0) {
      const lead = lines.slice(0, start).join(" ").trim();
      if (lead) blocks.push({ type: "paragraph", children: parseInline(lead) });
      const items: string[] = [];
      for (const line of lines.slice(start)) {
        const item = /^(?:- |\d+\. )(.*)$/.exec(line);
        if (item) items.push(item[1]!);
        else if (items.length > 0) items[items.length - 1] += ` ${line.trim()}`;
      }
      blocks.push({ type: "list", ordered: /^\d/.test(lines[start]!), items: items.map(parseInline) });
      continue;
    }
    blocks.push({ type: "paragraph", children: parseInline(lines.join(" ")) });
  }
  return { data, blocks };
}

/** The words alone, for search and for descriptions. */
export function plainText(blocks: Block[]): string {
  const inline = (nodes: Inline[]): string =>
    nodes.map((node) => (node.type === "text" ? node.text : node.type === "token" ? "" : inline(node.children))).join("");
  return blocks
    .map((block) => {
      if (block.type === "heading") return block.text;
      if (block.type === "paragraph") return inline(block.children);
      if (block.type === "list") return block.items.map(inline).join(". ");
      if (block.type === "table") return [block.head, ...block.rows].map((row) => row.map(inline).join(", ")).join(". ");
      return "";
    })
    .filter(Boolean)
    .join("\n");
}
