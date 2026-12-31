import Link from "next/link";
import type { ReactNode } from "react";
import { Coming } from "@/components/ui/coming";
import { cn } from "@/lib/cn";
import type { Priority } from "@/server/db/types.generated";
import { priorities, shortId } from "./labels";
import { count } from "./words";

/** The pieces every administration page is made of: hairlines, plain words, and nothing that floats. */

export const textLink = "underline decoration-ink/30 underline-offset-4 transition-colors hover:decoration-ink";

export function PageTitle({ title, children, aside }: { title: string; children?: ReactNode; aside?: ReactNode }) {
  return (
    <header className="mb-10 flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
      <div className="min-w-0">
        <h1 className="type-heading">{title}</h1>
        {children ? <div className="mt-2 max-w-2xl text-muted">{children}</div> : null}
      </div>
      {aside}
    </header>
  );
}

export function Section({
  title, note, aside, className, children,
}: {
  title: string;
  note?: ReactNode;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn("min-w-0 border-t border-line-strong pt-5", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 className="type-title">{title}</h2>
        {aside}
      </div>
      {note ? <p className="type-small mt-1 max-w-2xl text-muted">{note}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}

const tones = { neutral: "bg-line-strong", danger: "bg-danger", caution: "bg-ornament", positive: "bg-positive" } as const;
export type Tone = keyof typeof tones;

/** A state in words, with a mark beside it. Colour never carries the meaning alone. */
export function State({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return (
    <span className={cn("type-small inline-flex items-center gap-2 whitespace-nowrap", tone === "danger" ? "font-medium text-ink" : "text-ink-soft", className)}>
      <span aria-hidden className={cn("size-2 shrink-0", tones[tone], tone === "danger" ? "rotate-45" : "rounded-full")} />
      {children}
    </span>
  );
}

const priorityTone: Record<Priority, Tone> = { emergency: "danger", urgent: "caution", routine: "neutral" };
export const PriorityState = ({ value }: { value: Priority }) => <State tone={priorityTone[value]}>{priorities[value]}</State>;

export function Facts({ items, className }: { items: [string, ReactNode][]; className?: string }) {
  return (
    <dl className={cn("divide-y divide-line border-y border-line", className)}>
      {items.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-6 py-2.5">
          <dt className="type-small shrink-0 text-muted">{label}</dt>
          <dd className="min-w-0 text-end [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export type Column = {
  label: string;
  end?: boolean;
  /** Holds a control, so its heading adds nothing beside it on a phone. */
  action?: boolean;
  className?: string;
};

/**
 * On a phone each row becomes a short block with its headings beside the values. `stack={false}` is
 * for tables that are compared column by column, which scroll inside themselves instead.
 * The roles are written out because browsers drop them when a table is displayed as blocks.
 */
export function Table({
  label, columns, rows, empty = "Nothing here.", stack = true,
}: {
  label: string;
  columns: Column[];
  rows: { key: string; cells: ReactNode[] }[];
  empty?: ReactNode;
  stack?: boolean;
}) {
  if (rows.length === 0) return <p className="border-y border-line py-6 text-muted">{empty}</p>;
  return (
    <div role="region" aria-label={label} tabIndex={0} className="relative -mx-1 overflow-x-auto px-1">
      <table
        role="table"
        className={cn(
          "w-full border-collapse text-start text-[0.9375rem]",
          // Straight after a row of views, the line under those does for this one too.
          stack && "max-sm:block max-sm:border-t max-sm:border-line-strong max-sm:[nav+div>&]:-mt-6 max-sm:[nav+div>&]:border-t-0",
        )}
      >
        <thead role="rowgroup" className={cn(stack && "max-sm:sr-only")}>
          <tr role="row" className="border-b border-line-strong">
            {columns.map((column, index) => (
              <th
                key={column.label}
                role="columnheader"
                scope="col"
                className={cn(
                  "type-small whitespace-nowrap py-2.5 pe-6 text-start font-medium text-muted last:pe-0",
                  !stack && index === 0 && "start-0 bg-canvas max-sm:sticky",
                  column.end && "text-end",
                  column.className,
                )}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className={cn(stack && "max-sm:block")}>
          {rows.map((row) => (
            <tr key={row.key} role="row" className={cn("border-b border-line align-baseline", stack && "max-sm:block max-sm:py-3.5")}>
              {row.cells.map((cell, index) => {
                const column = columns[index]!;
                const headed = stack && index > 0 && !column.action;
                return (
                  <td
                    key={column.label}
                    role="cell"
                    data-label={headed ? column.label : undefined}
                    className={cn(
                      "py-3.5 pe-6 last:pe-0",
                      column.end && "figures-tabular sm:text-end",
                      column.end && !stack && "text-end",
                      !stack && index === 0 && "start-0 bg-canvas max-sm:sticky",
                      stack && "max-sm:block max-sm:py-1 max-sm:pe-0",
                      headed && "max-sm:grid max-sm:grid-cols-[6.5rem_minmax(0,1fr)] max-sm:items-baseline max-sm:gap-x-4 max-sm:before:text-muted max-sm:before:content-[attr(data-label)]",
                      stack && (cell === "" || cell === null || cell === undefined) && "max-sm:hidden",
                      column.className,
                    )}
                  >
                    {headed ? <div className="min-w-0 max-sm:justify-self-start">{cell}</div> : cell}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Views of the same list, as links, so any of them can be bookmarked or sent to a colleague.
 * `flush` is for a list of rows, whose first row uses this rule as its own.
 */
export function Views({ label, items, flush }: { label: string; items: { href: string; label: string; count?: number; current: boolean }[]; flush?: boolean }) {
  return (
    <nav aria-label={label} className={cn("border-b border-line", !flush && "mb-6")}>
      <div className="scrollbar-none -mx-1 -mb-px flex gap-7 overflow-x-auto px-1">
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={item.current ? "page" : undefined}
            className={cn(
              "relative flex h-11 shrink-0 items-center gap-2 border-b-2 border-transparent text-[0.9375rem] text-muted transition-colors hover:text-ink",
              item.current && "border-accent font-medium text-ink",
            )}
          >
            {item.label}
            {item.count === undefined ? null : <span className="type-small figures-tabular text-muted">{count(item.count)}</span>}
            <Coming className="inset-x-0 -bottom-0.5 h-0.5" />
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** One row to each item, with hairlines between. */
export const Rows = ({ flush, children }: { flush?: boolean; children: ReactNode }) => (
  <ul className={cn("divide-y divide-line border-b border-line", !flush && "border-t")}>{children}</ul>
);

export function Pages({ newer, older }: { newer: string | null; older: string | null }) {
  if (!newer && !older) return null;
  return (
    <nav aria-label="Pages" className="mt-8 flex justify-between gap-6">
      {newer ? <Link href={newer} className={textLink}>Newer</Link> : <span />}
      {older ? <Link href={older} className={textLink}>Older</Link> : null}
    </nav>
  );
}

/** A member's name where the reader may see names, and a short reference where they may not. */
export function Member({ id, name, link = true }: { id: string | null; name: string | null | undefined; link?: boolean }) {
  if (!id) return <span className="text-muted">Deleted account</span>;
  const label = name || `Member ${shortId(id)}`;
  return link && name !== undefined ? <Link href={`/admin/members/${id}`} className={textLink}>{label}</Link> : <span>{label}</span>;
}

export const Nothing = ({ flush, children }: { flush?: boolean; children: ReactNode }) => (
  <p className={cn("border-b border-line py-10 text-center text-muted", !flush && "border-t")}>{children}</p>
);

/** Text somebody else wrote, set apart from our own words. */
export const Quote = ({ children, className }: { children: ReactNode; className?: string }) => (
  <blockquote className={cn("max-w-prose whitespace-pre-line border-s-2 border-ornament ps-4 [overflow-wrap:anywhere]", className)}>{children}</blockquote>
);
