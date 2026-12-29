import type { ReactNode } from "react";

/** Each page settles in rather than snapping, and does nothing at all for people who prefer stillness. */
export default function MemberTemplate({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 flex-1 animate-fade-in flex-col">{children}</div>;
}
