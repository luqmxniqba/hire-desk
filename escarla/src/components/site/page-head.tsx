import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** The opening of every inner page on the public site: a title that has room, then one paragraph. */
export function PageHead({ title, lead, className, children }: { title: ReactNode; lead?: ReactNode; className?: string; children?: ReactNode }) {
  return (
    <header className={cn("page-width page-gutter pt-20 pb-14 lg:pt-32 lg:pb-20", className)}>
      <h1 className="type-display max-w-[16ch]">{title}</h1>
      {lead ? <p className="type-lead mt-6 max-w-[40rem] text-ink-soft lg:mt-8">{lead}</p> : null}
      {children}
    </header>
  );
}
