"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useFormat } from "@/i18n/format";

const minute = 60_000;

/** "4 minutes ago", then "Yesterday", then a date. Keeps itself current while it is on screen. */
export function TimeAgo({ at, className }: { at: string | Date; className?: string }) {
  const t = useTranslations("common.ago");
  const format = useFormat();
  const date = typeof at === "string" ? new Date(at) : at;
  // Rendered from the server's clock first, then from this device's, so both agree on markup.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = setInterval(update, minute);
    return () => clearInterval(timer);
  }, []);

  const elapsed = now === null ? null : now - date.getTime();
  let text = format.dateTime(date, "short");
  if (elapsed !== null) {
    if (elapsed < minute) text = t("now");
    else if (elapsed < 60 * minute) text = t("minutes", { count: Math.floor(elapsed / minute) });
    else if (elapsed < 24 * 60 * minute) text = t("hours", { count: Math.floor(elapsed / (60 * minute)) });
    else if (elapsed < 48 * 60 * minute) text = t("yesterday");
    else if (elapsed < 7 * 24 * 60 * minute) text = t("days", { count: Math.floor(elapsed / (24 * 60 * minute)) });
  }
  return (
    <time dateTime={date.toISOString()} className={className} title={format.dateTime(date, "day")}>
      {text}
    </time>
  );
}
