import type { ReactNode } from "react";
import { Monogram } from "./brand/monogram";

/** Shared composition for pages that are the end of a road: not found, errors, account notices. */
export function ClosingPage({ title, children, actions }: { title: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <main id="content" tabIndex={-1} data-tone="ink" className="grid min-h-svh content-center bg-canvas outline-none">
      <div className="page-gutter mx-auto w-full max-w-3xl py-20">
        <Monogram className="h-9 w-auto text-ornament" />
        <h1 className="type-display mt-12">{title}</h1>
        <div className="type-lead mt-6 max-w-[34rem] text-ink-soft">{children}</div>
        {actions ? <div className="mt-10 flex flex-wrap gap-4">{actions}</div> : null}
      </div>
    </main>
  );
}
