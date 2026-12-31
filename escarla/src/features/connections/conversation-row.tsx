import { useTranslations } from "next-intl";
import { Avatar } from "@/components/ui/member-photo";
import { TimeAgo } from "@/components/ui/time-ago";
import type { Conversation } from "@/features/messages/conversations";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { typeset } from "@/lib/typography";

/** The last thing said, in one line, the same wherever a conversation is listed. */
export function useLastLine() {
  const t = useTranslations("messages.list");
  return ({ last }: Pick<Conversation, "last">): string => {
    if (!last) return t("fresh");
    if (last.kind === "image") return last.mine ? t("pictureMine") : t("picture");
    return last.mine ? t("you", { text: typeset(last.text) }) : typeset(last.text);
  };
}

export function ConversationRow({ conversation, current = false, className }: {
  conversation: Conversation;
  current?: boolean;
  className?: string;
}) {
  const nav = useTranslations("app.nav");
  const line = useLastLine()(conversation);
  const { id, person, unread, last, matchedAt } = conversation;
  return (
    <Link
      href={`/messages/${id}`}
      aria-current={current ? "page" : undefined}
      className={cn("flex items-center gap-4 py-3.5 transition-colors hover:bg-ink/[0.03]", current && "bg-ink/[0.05]", className)}
    >
      <Avatar photo={person.photo} name={person.name} />
      <span className="min-w-0 grow">
        <span className="flex items-baseline justify-between gap-3">
          <span className={cn("truncate font-display text-[1.25rem] leading-tight", unread > 0 && "font-medium")}>{person.name}</span>
          <TimeAgo at={last?.at ?? matchedAt} className="type-caption shrink-0 text-muted" />
        </span>
        <span className="mt-0.5 flex items-center justify-between gap-3">
          <span className={cn("truncate text-[0.9375rem]", unread > 0 || !last ? "text-ink" : "text-muted")}>{line}</span>
          {unread > 0 ? (
            <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-burgundy px-1.5 text-[0.75rem] leading-none text-ivory figures-tabular">
              <span aria-hidden>{unread}</span>
              <span className="sr-only">{nav("unread", { count: unread })}</span>
            </span>
          ) : null}
        </span>
      </span>
    </Link>
  );
}
