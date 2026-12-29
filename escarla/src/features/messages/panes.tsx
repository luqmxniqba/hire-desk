"use client";

import type { ReactNode } from "react";
import { usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/cn";

/** The list and a conversation side by side on a desk, and one after the other on a phone. */
export function Panes({ list, children }: { list: ReactNode; children: ReactNode }) {
  const reading = usePathname() !== "/messages";
  return (
    <div data-immersive className="page-width flex min-h-0 w-full flex-1 lg:border-x lg:border-line">
      <div className={cn("min-h-0 w-full flex-col lg:flex lg:w-[23rem] lg:shrink-0 lg:border-e lg:border-line", reading ? "hidden" : "flex")}>
        {list}
      </div>
      <div className={cn("min-h-0 min-w-0 flex-1 flex-col lg:flex", reading ? "flex" : "hidden")}>{children}</div>
    </div>
  );
}
