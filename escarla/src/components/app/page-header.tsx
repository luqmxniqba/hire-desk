import type { ReactNode } from "react";
import { BackButton } from "./back-button";

/** The top of a page one level down: a way back, and a title the size its place deserves. */
export function PageHeader({ title, back, children }: { title: ReactNode; back: string; children?: ReactNode }) {
  return (
    <header className="mb-8 lg:mb-12">
      <div className="-ms-3 mb-2 flex items-center lg:mb-4">
        <BackButton fallback={back} />
      </div>
      <h1 className="type-display">{title}</h1>
      {children ? <div className="mt-3 max-w-prose text-muted">{children}</div> : null}
    </header>
  );
}
