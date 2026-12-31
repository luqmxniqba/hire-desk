"use client";

import { Lock, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Dialog as Primitive } from "radix-ui";
import { useEffect, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/choice";
import { Dialog } from "@/components/ui/dialog";
import { useAction } from "@/components/ui/use-action";
import { cn } from "@/lib/cn";
import { newId } from "@/lib/plain-http";
import { acceptedImages, prepareImage } from "@/lib/prepare-image";
import { openPicture } from "./actions";
import type { Message } from "./types";

const seconds = 30;
const source = (id: string, size: "m" | "l") => `/api/media/message/${id}?size=${size}`;

/**
 * A picture always arrives covered, whoever sent it: opening it is the reader's decision, made
 * when nobody is looking over their shoulder.
 */
export function PictureBubble({ message, conversation, name, onChange }: {
  message: Message;
  conversation: string;
  name: string;
  onChange: (message: Message) => void;
}) {
  const t = useTranslations("messages.picture");
  const [showing, setShowing] = useState(false);
  const { run, pending } = useAction(openPicture, {
    toast: true,
    onSuccess: (opened) => {
      if (opened.picture?.once) setShowing(true);
      onChange(opened);
    },
  });
  const picture = message.picture;
  if (!picture) return <p className="rounded-lg border border-dashed border-line-strong px-4 py-3 text-muted">{t("gone")}</p>;

  const label = message.mine ? t("mine") : t("from", { name });
  const frame = { aspectRatio: `${picture.width} / ${picture.height}` } satisfies CSSProperties;
  const box = "relative block w-[min(17rem,68vw)] max-h-96 overflow-hidden rounded-lg";

  return (
    <>
      {picture.state === "open" ? (
        <button type="button" onClick={() => setShowing(true)} className={cn(box, "cursor-zoom-in bg-sunk")} style={frame}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={source(message.id, "m")} alt={label} className="absolute inset-0 size-full object-cover" loading="lazy" draggable={false} />
        </button>
      ) : (
        <div
          data-tone="wine"
          className={cn(box, "veil-surface grid min-h-52 place-content-center justify-items-center gap-3 p-5 text-center text-ivory")}
          style={{ ...frame, "--veil-image": picture.veil ? `url("${picture.veil}")` : "none" } as CSSProperties}
        >
          <Lock aria-hidden className="size-5" strokeWidth={1.25} />
          <p className="type-small">{label}</p>
          {picture.state === "veiled" ? (
            <>
              <Button size="sm" variant="outline" pending={pending} onClick={() => run({ conversation, message: message.id })}>
                {picture.once ? t("openOnce") : t("open")}
              </Button>
              {picture.once ? <p className="type-caption text-ivory/80">{t("onceBody")}</p> : null}
            </>
          ) : (
            <p className="type-caption text-ivory/80">{picture.state === "sent" ? t("unopened") : t("opened")}</p>
          )}
        </div>
      )}
      {showing ? (
        <FullPicture
          id={message.id}
          label={label}
          once={picture.once}
          onClose={() => {
            setShowing(false);
            if (picture.once) onChange({ ...message, picture: { ...picture, state: "opened" } });
          }}
        />
      ) : null}
    </>
  );
}

function FullPicture({ id, label, once, onClose }: { id: string; label: string; once: boolean; onClose: () => void }) {
  const t = useTranslations("common.actions");
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (!once) return;
    if (left <= 0) return onClose();
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
  }, [left, once, onClose]);
  return (
    <Primitive.Root open onOpenChange={(open) => !open && onClose()}>
      <Primitive.Portal>
        <Primitive.Content
          data-tone="ink"
          aria-describedby={undefined}
          className="fixed inset-0 z-50 flex flex-col bg-obsidian text-ivory outline-none data-[state=open]:animate-fade-in"
        >
          <div className="flex items-center justify-between gap-4 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 sm:px-8">
            <Primitive.Title className="type-small">{label}</Primitive.Title>
            {once ? <p role="timer" className="figures-tabular ms-auto">{left}</p> : null}
            <Primitive.Close aria-label={t("close")} className="-me-2 grid size-11 place-items-center rounded-full">
              <X aria-hidden className="size-6" strokeWidth={1.25} />
            </Primitive.Close>
          </div>
          <div className="grid min-h-0 flex-1 place-items-center px-4 pb-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={source(id, "l")} alt={label} draggable={false} onContextMenu={(event) => event.preventDefault()} className="max-h-full max-w-full object-contain" />
          </div>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

/** Choosing a picture, and deciding how long it lasts, before anything leaves the device. */
export function SharePicture({ conversation, name, open, onOpenChange, onSent }: {
  conversation: string;
  name: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSent: (message: Message) => void;
}) {
  const t = useTranslations("messages.picture");
  const c = useTranslations("common");
  const locale = useLocale();
  // The picture keeps its number until it has gone, so that trying again after a lost connection doesn’t send it twice.
  const [file, setFile] = useState<{ blob: File; preview: string; client: string } | null>(null);
  const [once, setOnce] = useState(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const choose = (chosen: File | undefined) => {
    if (!chosen) return;
    if (file) URL.revokeObjectURL(file.preview);
    setProblem(null);
    setFile({ blob: chosen, preview: URL.createObjectURL(chosen), client: newId() });
  };
  const finish = () => {
    if (file) URL.revokeObjectURL(file.preview);
    setFile(null);
    setOnce(false);
    setProblem(null);
    onOpenChange(false);
  };
  const share = async () => {
    if (!file || sending) return;
    setSending(true);
    setProblem(null);
    try {
      const query = new URLSearchParams({ client: file.client, once: once ? "1" : "0" });
      const response = await fetch(`/api/conversations/${conversation}/picture?${query}`, {
        method: "POST",
        headers: { "x-escarla-locale": locale },
        body: await prepareImage(file.blob),
      });
      const answer = (await response.json()) as { ok: true; data: { message: Message } } | { ok: false; error: string };
      if (answer.ok) {
        onSent(answer.data.message);
        finish();
      } else setProblem(answer.error);
    } catch {
      setProblem(navigator.onLine ? c("error.title") : c("offline.title"));
    } finally {
      setSending(false);
    }
  };

  const picker = "relative inline-flex cursor-pointer focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-accent";
  const input = (
    <input
      type="file"
      accept={acceptedImages}
      className="absolute inset-0 size-full cursor-pointer opacity-0"
      aria-label={file ? t("change") : t("choose")}
      onChange={(event) => choose(event.target.files?.[0])}
    />
  );
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : finish())} title={t("title")} description={t("body", { name })}>
      {file ? (
        <div className="grid gap-6">
          <div className="flex items-end gap-5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={file.preview} alt={t("mine")} className="max-h-56 max-w-[60%] rounded-md object-contain" />
            <span className={cn(picker, "type-small min-h-11 items-center underline underline-offset-4")}>
              {t("change")}
              {input}
            </span>
          </div>
          <Switch label={t("once", { name })} detail={t("onceDetail")} checked={once} onChange={(event) => setOnce(event.target.checked)} />
          {problem ? <p role="alert" className="type-small text-danger">{problem}</p> : null}
          <Button width="full" pending={sending} onClick={share}>{t("send")}</Button>
        </div>
      ) : (
        <span className={cn(picker, "w-full")}>
          <span aria-hidden className="grid h-36 w-full place-items-center rounded-md border border-dashed border-line-strong text-ink">{t("choose")}</span>
          {input}
        </span>
      )}
    </Dialog>
  );
}
