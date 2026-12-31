"use client";

import { useLinkStatus } from "@/i18n/navigation";
import { cn } from "@/lib/cn";

/**
 * Answers a tap at once: while the next page is on its way, the link that leads there is marked
 * faintly. A page that arrives straight away never shows it.
 */
export function Coming({ className }: { className?: string }) {
  const { pending } = useLinkStatus();
  return pending ? (
    <span aria-hidden data-coming className={cn("pointer-events-none absolute animate-fade-in bg-accent/50 [animation-delay:120ms]", className)} />
  ) : null;
}
