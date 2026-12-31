"use client";

import { Copy, Flag, Languages, MoreHorizontal, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Menu, MenuItem } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/components/ui/use-action";
import { cn } from "@/lib/cn";
import { copyText } from "@/lib/plain-http";
import { translateText } from "./actions";
import { PictureBubble } from "./picture";
import type { Message } from "./types";

const link = /\bhttps?:\/\/[^\s<>"]+/gi;

/** Web addresses are shown as text and never as links: a tap should not be able to leave the site. */
const plain = (text: string) => text.replace(link, (address) => address.replace(/^https?:\/\//i, ""));

export const bubble = (mine: boolean, last: boolean) =>
  cn(
    "max-w-[min(34rem,80vw)] rounded-lg px-4 py-2.5 leading-[1.5] break-words whitespace-pre-wrap sm:max-w-[min(34rem,75%)]",
    mine ? "bg-accent text-on-accent" : "border border-line bg-raised text-ink",
    last && (mine ? "rounded-ee-xs" : "rounded-es-xs"),
  );

export function Bubble({ message, conversation, name, last, translates, onChange, onReport }: {
  message: Message;
  conversation: string;
  name: string;
  /** Closes a run of messages from the same person. */
  last: boolean;
  translates: boolean;
  onChange: (message: Message) => void;
  onReport: () => void;
}) {
  const t = useTranslations("messages");
  const show = useToast();
  const [translation, setTranslation] = useState<string | null>(null);
  const { run, pending } = useAction(translateText, { toast: true, onSuccess: ({ text }) => setTranslation(text) });
  const { mine } = message;

  if (message.state === "removed") {
    return <p className="rounded-lg border border-dashed border-line-strong px-4 py-2.5 text-muted">{t("thread.removed")}</p>;
  }
  const menu = (
    <Menu
      align={mine ? "end" : "start"}
      trigger={
        <button
          type="button"
          aria-label={t("menu.message")}
          className="grid size-9 shrink-0 place-items-center self-center rounded-full text-muted opacity-0 transition-opacity group-hover/message:opacity-100 hover:text-ink focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-70"
        >
          <MoreHorizontal aria-hidden className="size-[1.125rem]" strokeWidth={1.5} />
        </button>
      }
    >
      {message.kind === "text" ? (
        <MenuItem onSelect={async () => { if (await copyText(message.text)) show(t("menu.copied")); }}>
          <Copy aria-hidden strokeWidth={1.5} />
          {t("menu.copy")}
        </MenuItem>
      ) : null}
      {!mine && message.kind === "text" ? (
        <MenuItem
          disabled={pending}
          onSelect={() => {
            if (translation) setTranslation(null);
            else if (translates) run({ conversation, message: message.id });
            else show(t("translation.locked"));
          }}
        >
          <Languages aria-hidden strokeWidth={1.5} />
          {translation ? t("menu.original") : t("menu.translate")}
        </MenuItem>
      ) : null}
      {mine ? null : (
        <MenuItem tone="danger" onSelect={onReport}>
          <Flag aria-hidden strokeWidth={1.5} />
          {t("menu.report")}
        </MenuItem>
      )}
    </Menu>
  );

  return (
    <div className={cn("group/message grid gap-1.5", mine ? "justify-items-end" : "justify-items-start")}>
      <div className={cn("flex w-full gap-1", mine && "flex-row-reverse")}>
        {message.kind === "image" ? (
          <PictureBubble {...{ message, conversation, name, onChange }} />
        ) : (
          <div className={cn(bubble(mine, last), message.state === "held" && "border border-dashed border-line-strong bg-transparent text-ink")}>
            {plain(translation ?? message.text)}
            {translation ? <span className="type-caption mt-1.5 block border-t border-line pt-1.5 text-muted">{t("translation.label")}</span> : null}
            {pending ? <span role="status" className="type-caption mt-1.5 block text-muted">{t("translation.working")}</span> : null}
          </div>
        )}
        {mine && message.kind === "image" ? null : menu}
      </div>
      {message.caution ? (
        <p className="type-small flex max-w-md gap-2.5 border-s-2 border-caution ps-3 text-ink-soft">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-caution" strokeWidth={1.5} />
          {t(`caution.${message.caution}`)}
        </p>
      ) : null}
      {message.state === "held" ? (
        <p className="type-small max-w-md text-end text-muted">{t("thread.held", { name })}</p>
      ) : null}
    </div>
  );
}
