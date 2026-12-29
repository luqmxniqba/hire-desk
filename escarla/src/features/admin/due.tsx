"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { useFormat } from "@/i18n/format";

const words = (minutes: number) => {
  if (minutes < 1) return "less than a minute";
  if (minutes < 60) return `${Math.floor(minutes)} min`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h`;
  return `${Math.floor(minutes / 1440)} days`;
};

/** How long is left, or how late it is. Counts down while the page stays open. */
export function Due({ at, className }: { at: string; className?: string }) {
  const format = useFormat();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = setInterval(update, 30_000);
    return () => clearInterval(timer);
  }, []);
  const left = now === null ? null : (Date.parse(at) - now) / 60_000;
  const late = left !== null && left < 0;
  return (
    <time dateTime={at} title={format.dateTime(new Date(at), "moment")} className={cn("figures-tabular whitespace-nowrap", late && "font-medium text-danger", className)}>
      {left === null ? format.dateTime(new Date(at), "short") : late ? `${words(-left)} late` : `${words(left)} left`}
    </time>
  );
}
