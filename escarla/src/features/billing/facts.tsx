import type { ReactNode } from "react";

/** A plain list of terms and what they mean here, the way a contract should read. */
export function Facts({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="divide-y divide-line border-y border-line">
      {items.map(([term, meaning], index) => (
        <div key={index} className="grid gap-x-6 gap-y-0.5 py-3.5 sm:grid-cols-[11rem_minmax(0,1fr)]">
          <dt className="text-muted">{term}</dt>
          <dd>{meaning}</dd>
        </div>
      ))}
    </dl>
  );
}
