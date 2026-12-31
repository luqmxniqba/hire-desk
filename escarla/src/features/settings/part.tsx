import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** One heading's worth of settings. */
export function Part({ id, title, body, aside, children, className }: {
  id?: string;
  title: ReactNode;
  body?: ReactNode;
  aside?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={cn("scroll-mt-28 border-t border-line pt-7 not-first:mt-14", className)}>
      <div className="flex items-baseline justify-between gap-6">
        <h2 className="type-heading">{title}</h2>
        {aside}
      </div>
      {body ? <p className="mt-2 max-w-prose text-muted">{body}</p> : null}
      {children ? <div className="mt-6">{children}</div> : null}
    </section>
  );
}

/** Rows of switches and facts between hairlines. */
export const rows = "divide-y divide-line border-y border-line";
