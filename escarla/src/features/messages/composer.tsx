"use client";

import { ArrowUp, ImagePlus, Languages, Lightbulb, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useImperativeHandle, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Menu, MenuItem } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { useAction } from "@/components/ui/use-action";
import { cn } from "@/lib/cn";
import { limits } from "@/lib/vocabulary";
import { translateText } from "./actions";
import { SharePicture } from "./picture";
import type { Message } from "./types";
import type { useThread } from "./use-thread";

export type ComposerHandle = { focus: () => void };

/** Where a message is written. Whatever helps with it only ever fills the box; sending is always the member's own tap. */
export function Composer({ ref, id, name, thread, blocked, translates, onIdeas }: {
  ref: Ref<ComposerHandle>;
  id: string;
  name: string;
  thread: ReturnType<typeof useThread>;
  blocked: "verify" | "restricted" | "waiting" | null;
  translates: boolean;
  onIdeas: () => void;
}) {
  const t = useTranslations("messages");
  const c = useTranslations("common.actions");
  const box = useRef<HTMLTextAreaElement>(null);
  const [sharing, setSharing] = useState(false);
  const { draft, setDraft, nudge, setNudge, submit } = thread;
  const translation = useAction(translateText, { toast: true, onSuccess: ({ text }) => setDraft(text) });
  useImperativeHandle(ref, () => ({ focus: () => box.current?.focus() }), []);

  const text = draft.trim();
  const over = draft.length - limits.message;
  const ready = text.length > 0 && over <= 0;
  const go = () => {
    if (!ready) return;
    setDraft("");
    void submit(text);
    box.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // With a real keyboard Enter sends. On a touch screen it starts a new line, and the button sends.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    if (matchMedia("(pointer: coarse)").matches) return;
    event.preventDefault();
    go();
  };

  const edge = "border-t border-line bg-canvas px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:px-8 lg:pb-5";
  if (blocked) {
    return (
      <div className={cn(edge, "flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4")}>
        <p className="text-ink-soft">{blocked === "waiting" ? t("composer.waiting", { name }) : t(`composer.${blocked}`)}</p>
        {blocked === "verify" ? <ButtonLink href="/welcome/verify" size="sm">{t("composer.verifyAction")}</ButtonLink> : null}
      </div>
    );
  }

  return (
    <div className={edge}>
      <div className="mx-auto max-w-3xl">
        {nudge ? (
          <Notice
            tone="caution"
            role="alert"
            title={t("nudge.title")}
            className="mb-3 animate-rise-in"
            action={
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                <Button
                  size="sm"
                  onClick={() => {
                    setDraft(nudge.text);
                    setNudge(null);
                    box.current?.focus();
                  }}
                >
                  {t("nudge.edit")}
                </Button>
                <Button size="sm" variant="quiet" onClick={() => void submit(nudge.text, { confirmed: true })}>
                  {t("nudge.send")}
                </Button>
              </div>
            }
          >
            <p>{t(`nudge.${nudge.reason}`, { name })}</p>
            <p className="mt-2 border-s border-line-strong ps-3 text-ink italic">{nudge.text}</p>
          </Notice>
        ) : null}
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            go();
          }}
        >
          <Menu
            align="start"
            trigger={
              <button type="button" aria-label={c("more")} className="grid size-11 shrink-0 place-items-center rounded-full border border-line-strong hover:border-ink">
                <Plus aria-hidden className="size-5" strokeWidth={1.5} />
              </button>
            }
          >
            <MenuItem onSelect={() => setSharing(true)}>
              <ImagePlus aria-hidden strokeWidth={1.5} />
              {t("composer.picture")}
            </MenuItem>
            <MenuItem onSelect={onIdeas}>
              <Lightbulb aria-hidden strokeWidth={1.5} />
              {t("composer.ideas")}
            </MenuItem>
            {translates ? (
              <MenuItem disabled={!ready || translation.pending} onSelect={() => translation.run({ conversation: id, draft: text })}>
                <Languages aria-hidden strokeWidth={1.5} />
                {t("composer.translate")}
              </MenuItem>
            ) : null}
          </Menu>
          <textarea
            ref={box}
            rows={1}
            value={draft}
            aria-label={t("composer.label", { name })}
            aria-invalid={over > 0 || undefined}
            placeholder={t("composer.label", { name })}
            onChange={(event) => {
              setDraft(event.target.value);
              if (event.target.value.trim()) thread.onWriting();
            }}
            onKeyDown={onKeyDown}
            className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none rounded-lg border border-line-strong bg-raised px-4 py-2.5 text-base leading-[1.4] outline-none placeholder:text-muted focus:border-ink"
          />
          <button
            type="submit"
            disabled={!ready}
            aria-label={t("composer.send")}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-on-accent transition-[background-color,opacity] hover:bg-accent-hover disabled:opacity-35"
          >
            <ArrowUp aria-hidden className="size-5" strokeWidth={1.75} />
          </button>
        </form>
        {over > 0 ? <p role="alert" className="type-caption mt-2 text-danger">{t("composer.tooLong", { count: over })}</p> : null}
        {translation.pending ? <p role="status" className="type-caption mt-2 text-muted">{t("translation.working")}</p> : null}
      </div>
      <SharePicture conversation={id} name={name} open={sharing} onOpenChange={setSharing} onSent={(message: Message) => thread.receive(message)} />
    </div>
  );
}
