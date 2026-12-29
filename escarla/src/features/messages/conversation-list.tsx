"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { ButtonLink } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { ConversationRow } from "@/features/connections/conversation-row";
import { useDecisions } from "@/features/discovery/decisions";
import { usePathname } from "@/i18n/navigation";
import type { Conversation } from "./conversations";

export function ConversationList({ items }: { items: Conversation[] }) {
  const t = useTranslations("messages");
  const pathname = usePathname();
  const { marks } = useDecisions();
  const [archive, setArchive] = useState(false);
  const known = items.filter((item) => !marks[item.person.id]?.gone);
  const archived = known.filter((item) => item.archived);
  const shown = archive ? archived : known.filter((item) => !item.archived);
  // Beside an open conversation this is a list next to the page; on its own it is the page.
  const Title = pathname === "/messages" ? "h1" : "h2";

  return (
    <nav aria-label={t("list.label")} className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-end justify-between gap-4 px-5 pt-7 pb-4 lg:px-6 lg:pt-9">
        <Title className="type-heading">{archive ? t("list.archived") : t("title")}</Title>
        {archived.length > 0 || archive ? (
          <button
            type="button"
            onClick={() => setArchive(!archive)}
            className="type-small -my-2 py-2 underline decoration-ink/30 underline-offset-4 hover:decoration-ink"
          >
            {archive ? t("list.current") : `${t("list.archived")} (${archived.length})`}
          </button>
        ) : null}
      </div>
      {shown.length > 0 ? (
        <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto overscroll-contain border-t border-line">
          {shown.map((conversation) => (
            <li key={conversation.id}>
              <ConversationRow conversation={conversation} current={pathname === `/messages/${conversation.id}`} className="px-5 lg:px-6" />
            </li>
          ))}
        </ul>
      ) : archive ? (
        <p className="border-t border-line px-5 pt-5 text-muted lg:px-6">{t("empty.archived")}</p>
      ) : (
        <Empty
          title={t("empty.none.title")}
          action={<ButtonLink href="/discover">{t("empty.none.action")}</ButtonLink>}
          className="border-t border-line px-5 py-12 sm:py-12 lg:px-6"
        >
          {t("empty.none.body")}
        </Empty>
      )}
    </nav>
  );
}
