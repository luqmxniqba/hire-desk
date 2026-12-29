import { Fragment, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import type { Block, Inline } from "@/lib/markdown";

type Tokens = Record<string, ReactNode>;

function InlineNodes({ nodes, tokens }: { nodes: Inline[]; tokens: Tokens }) {
  return nodes.map((node, index) => {
    switch (node.type) {
      case "text":
        return <Fragment key={index}>{node.text}</Fragment>;
      case "strong":
        return (
          <strong key={index} className="font-semibold text-ink">
            <InlineNodes nodes={node.children} tokens={tokens} />
          </strong>
        );
      case "link":
        return node.href.startsWith("https://") ? (
          <a key={index} href={node.href} rel="noopener noreferrer">
            <InlineNodes nodes={node.children} tokens={tokens} />
          </a>
        ) : (
          <Link key={index} href={node.href}>
            <InlineNodes nodes={node.children} tokens={tokens} />
          </Link>
        );
      case "token":
        return <Fragment key={index}>{tokens[node.name] ?? null}</Fragment>;
    }
  });
}

/** Renders a parsed document. Tokens such as {{company}} are supplied by the page. */
export function Markdown({ blocks, tokens = {} }: { blocks: Block[]; tokens?: Tokens }) {
  return (
    <div className="prose-escarla">
      {blocks.map((block, index) => {
        switch (block.type) {
          case "heading": {
            const Heading = block.level === 2 ? "h2" : "h3";
            return (
              <Heading key={index} id={block.id}>
                {block.text}
              </Heading>
            );
          }
          case "paragraph":
            return (
              <p key={index}>
                <InlineNodes nodes={block.children} tokens={tokens} />
              </p>
            );
          case "list": {
            const List = block.ordered ? "ol" : "ul";
            return (
              <List key={index}>
                {block.items.map((item, position) => (
                  <li key={position}>
                    <InlineNodes nodes={item} tokens={tokens} />
                  </li>
                ))}
              </List>
            );
          }
          case "table":
            return (
              <div key={index} className="prose-table">
                <table>
                  <thead>
                    <tr>
                      {block.head.map((cell, position) => (
                        <th key={position} scope="col">
                          <InlineNodes nodes={cell} tokens={tokens} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, line) => (
                      <tr key={line}>
                        {row.map((cell, position) => (
                          <td key={position}>
                            <InlineNodes nodes={cell} tokens={tokens} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "block-token":
            return <Fragment key={index}>{tokens[block.name] ?? null}</Fragment>;
        }
      })}
    </div>
  );
}
