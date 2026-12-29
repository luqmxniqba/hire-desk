import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Nothing here yet, said well: what will appear, and the one thing to do about it. */
export function Empty({
  title, children, action, className, page = false,
}: {
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
  /** When this is all a page has to say, its title is the page's own heading. */
  page?: boolean;
}) {
  const Title = page ? "h1" : "h2";
  return (
    <div className={cn("grid max-w-xl gap-4 py-16 sm:py-24", className)}>
      <svg aria-hidden viewBox="0 0 64 24" className="h-6 w-16 fill-none stroke-ornament">
        <circle cx="12" cy="12" r="11" strokeWidth="1" />
        <circle cx="29" cy="12" r="11" strokeWidth="1" strokeDasharray="2.4 3" />
      </svg>
      <Title className="type-heading">{title}</Title>
      {children ? <div className="max-w-prose text-muted">{children}</div> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
