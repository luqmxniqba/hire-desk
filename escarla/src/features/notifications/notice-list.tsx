"use client";

import { BadgeCheck, Camera, CreditCard, Heart, LifeBuoy, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Monogram } from "@/components/brand/monogram";
import { Avatar } from "@/components/ui/member-photo";
import { TimeAgo } from "@/components/ui/time-ago";
import { Link, useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { markSeen } from "./actions";
import type { Notice, NoticeKind } from "./data";

const icons: Partial<Record<NoticeKind, typeof Heart>> = {
  like: Heart, verified: BadgeCheck, unverified: BadgeCheck, membership: CreditCard, hidden: ShieldCheck,
  refund_approved: CreditCard, refund_declined: CreditCard, safety: ShieldCheck, reopened: ShieldCheck, reviewed: ShieldCheck,
  appeal: ShieldCheck, photo: Camera, support: LifeBuoy,
};

/** Opening the page is what marks things as seen. What was new when it opened stays marked until it is left. */
export function NoticeList({ items }: { items: Notice[] }) {
  const t = useTranslations("app.notifications");
  const router = useRouter();
  const [fresh] = useState(() => new Set(items.filter((item) => !item.read).map((item) => item.id)));
  const latestUnread = items.find((item) => !item.read)?.at;

  useEffect(() => {
    if (!latestUnread) return;
    // A moment more than the newest one shown, because the database keeps finer time than a browser.
    const until = new Date(new Date(latestUnread).getTime() + 1).toISOString();
    void markSeen({ until }).then((result) => result.ok && router.refresh(), () => undefined);
  }, [latestUnread, router]);

  return (
    <ul className="divide-y divide-line border-y border-line">
      {items.map((item) => {
        const Icon = icons[item.kind];
        const isNew = fresh.has(item.id) || !item.read;
        const body = (
          <>
            {item.name ? (
              <Avatar photo={item.photo} name={item.name} />
            ) : (
              <span className="grid size-13 shrink-0 place-items-center rounded-full border border-line text-ornament-text">
                {Icon ? <Icon aria-hidden className="size-5" strokeWidth={1.5} /> : <Monogram className="h-5 w-auto" />}
              </span>
            )}
            <span className="min-w-0 grow">
              <span className={cn("block", isNew && "font-medium")}>{t(`kinds.${item.kind}`, { name: item.name })}</span>
              <TimeAgo at={item.at} className="type-small text-muted" />
            </span>
            {isNew ? (
              <span className="size-2 shrink-0 rounded-full bg-accent">
                <span className="sr-only">{t("new")}</span>
              </span>
            ) : null}
          </>
        );
        return (
          <li key={item.id}>
            {item.href ? (
              <Link href={item.href} className="flex items-center gap-4 py-4 transition-colors hover:bg-ink/[0.03]">{body}</Link>
            ) : (
              <div className="flex items-center gap-4 py-4">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
