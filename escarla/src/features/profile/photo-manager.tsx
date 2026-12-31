"use client";

import { ArrowDown, ArrowUp, Eye, MoreHorizontal, Plus, Star, Text, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceCard } from "@/components/ui/choice";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/field";
import { MemberPhoto } from "@/components/ui/member-photo";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/components/ui/use-action";
import { cn } from "@/lib/cn";
import { newId } from "@/lib/plain-http";
import { acceptedImages, prepareImage } from "@/lib/prepare-image";
import { audiences, limits, type Audience } from "@/lib/vocabulary";
import type { OwnPhoto } from "./data";
import { deletePhoto, reorderPhotos, setPhotoAudience, setPhotoDescription } from "./photo-actions";

type Upload = { key: string; preview: string };
type Answer = { ok: true; photo: OwnPhoto } | { ok: false; error: string };

/** A member's own photographs: add, order, describe, choose who sees them, remove. */
export function PhotoManager({ photos: initial, limit, onChange }: {
  photos: OwnPhoto[];
  limit: number;
  onChange?: (photos: OwnPhoto[]) => void;
}) {
  const t = useTranslations("profile.photos");
  const c = useTranslations("common");
  const locale = useLocale();
  const show = useToast();
  const picker = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState(initial);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [editing, setEditing] = useState<{ kind: "describe" | "visibility" | "remove"; photo: OwnPhoto } | null>(null);

  // Uploads finish in their own time, so each change builds on the latest list rather than the one last drawn.
  const latest = useRef(initial);
  const update = (change: (current: OwnPhoto[]) => OwnPhoto[]) => {
    latest.current = change(latest.current);
    setPhotos(latest.current);
    onChange?.(latest.current);
  };
  const arrange = useAction(reorderPhotos, { toast: true });
  const move = (from: number, to: number) => {
    const next = [...photos];
    next.splice(to, 0, next.splice(from, 1)[0]!);
    update(() => next);
    arrange.run({ order: next.map((photo) => photo.id) });
  };

  async function send(file: File) {
    const upload = { key: newId(), preview: URL.createObjectURL(file) };
    setUploads((current) => [...current, upload]);
    let answer: Answer;
    try {
      const body = await prepareImage(file);
      const response = await fetch("/api/photos", {
        method: "POST",
        body,
        headers: { "content-type": body.type || "application/octet-stream", "x-escarla-locale": locale },
      });
      answer = (await response.json()) as Answer;
    } catch {
      answer = { ok: false, error: navigator.onLine ? c("error.title") : c("offline.title") };
    }
    URL.revokeObjectURL(upload.preview);
    setUploads((current) => current.filter((other) => other.key !== upload.key));
    if (!answer.ok) return show(answer.error, { tone: "danger" });
    const { photo } = answer;
    update((current) => [...current, photo]);
    show(photo.status === "pending" ? t("addedPending") : t("added"));
  }

  const room = limit - photos.length - uploads.length;
  return (
    <div>
      <p className="figures-tabular type-small mb-4 text-muted">{t("count", { count: photos.length, limit })}</p>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        {photos.map((photo, index) => (
          <li key={photo.id} className={cn("relative", index === 0 && "col-span-2 row-span-2")}>
            <MemberPhoto
              photo={photo}
              sizes={index === 0 ? "(min-width: 640px) 30rem, 92vw" : "(min-width: 640px) 15rem, 45vw"}
              className={cn("aspect-4/5 w-full", photo.audience === "hidden" && "opacity-60", index === 0 && "h-full")}
            />
            <div data-tone="ink" className="absolute start-2 top-2 flex flex-wrap gap-1.5 text-[0.8125rem]">
              {index === 0 ? <Label>{t("first")}</Label> : null}
              {photo.status === "pending" ? <Label>{t("pending")}</Label> : null}
              {photo.status === "rejected" ? <Label tone="danger">{t("rejected")}</Label> : null}
              {photo.audience !== "everyone" ? <AudienceLabel audience={photo.audience} /> : null}
            </div>
            <div className="absolute end-2 bottom-2">
              <Menu
                trigger={
                  <button
                    type="button"
                    data-tone="ink"
                    className="grid size-11 place-items-center rounded-full bg-obsidian/80 text-ivory hover:bg-obsidian"
                    aria-label={t("menu", { number: index + 1 })}
                  >
                    <MoreHorizontal className="size-5" strokeWidth={1.5} />
                  </button>
                }
              >
                {index > 0 ? (
                  <MenuItem onSelect={() => move(index, 0)}>
                    <Star strokeWidth={1.5} />
                    {t("makeFirst")}
                  </MenuItem>
                ) : null}
                {index > 1 ? (
                  <MenuItem onSelect={() => move(index, index - 1)}>
                    <ArrowUp strokeWidth={1.5} />
                    {t("earlier")}
                  </MenuItem>
                ) : null}
                {index < photos.length - 1 ? (
                  <MenuItem onSelect={() => move(index, index + 1)}>
                    <ArrowDown strokeWidth={1.5} />
                    {t("later")}
                  </MenuItem>
                ) : null}
                <MenuItem onSelect={() => setEditing({ kind: "describe", photo })}>
                  <Text strokeWidth={1.5} />
                  {t("describe")}
                </MenuItem>
                <MenuItem onSelect={() => setEditing({ kind: "visibility", photo })}>
                  <Eye strokeWidth={1.5} />
                  {t("visibility")}
                </MenuItem>
                <MenuSeparator />
                <MenuItem tone="danger" onSelect={() => setEditing({ kind: "remove", photo })}>
                  <Trash2 strokeWidth={1.5} />
                  {t("remove")}
                </MenuItem>
              </Menu>
            </div>
          </li>
        ))}
        {uploads.map((upload) => (
          <li key={upload.key} className="relative aspect-4/5 overflow-hidden bg-sunk" aria-busy>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={upload.preview} alt="" className="size-full scale-105 object-cover opacity-50 blur-sm" />
            <p className="type-small absolute inset-x-0 bottom-3 animate-breathe text-center">{t("adding")}</p>
          </li>
        ))}
        {room > 0 ? (
          <li className={cn(photos.length === 0 && uploads.length === 0 && "col-span-2 row-span-2")}>
            <button
              type="button"
              onClick={() => picker.current?.click()}
              className="grid aspect-4/5 size-full place-content-center justify-items-center gap-3 border border-dashed border-line-strong p-4 text-center transition-colors hover:border-ink hover:bg-ink/[0.03]"
            >
              <Plus className="size-6" strokeWidth={1.25} aria-hidden />
              <span className="type-small font-medium">{t("add")}</span>
            </button>
          </li>
        ) : null}
      </ul>
      <input
        ref={picker}
        type="file"
        accept={acceptedImages}
        multiple
        hidden
        onChange={(event) => {
          const files = [...(event.target.files ?? [])].slice(0, room);
          event.target.value = "";
          // One at a time: kinder to a phone's memory and to a slow connection.
          void files.reduce((queue, file) => queue.then(() => send(file)), Promise.resolve());
        }}
      />
      <p className="type-caption mt-4 text-muted">{t("hint")}</p>
      {photos.some((photo) => photo.status === "rejected") ? (
        <div className="type-caption mt-2 text-danger">
          {[...new Set(photos.flatMap((photo) => (photo.status === "rejected" && photo.why ? [photo.why] : [])))].map((why) => (
            <p key={why}>{t(`rejectedWhy.${why}`)}</p>
          ))}
          <p>{t("rejectedBody")}</p>
        </div>
      ) : null}

      {editing?.kind === "describe" ? (
        <DescribeDialog
          photo={editing.photo}
          onClose={() => setEditing(null)}
          onSaved={(alt) => update((current) => current.map((photo) => (photo.id === editing.photo.id ? { ...photo, alt } : photo)))}
        />
      ) : null}
      {editing?.kind === "visibility" ? (
        <VisibilityDialog
          photo={editing.photo}
          onClose={() => setEditing(null)}
          onSaved={(audience) =>
            update((current) => current.map((photo) => (photo.id === editing.photo.id ? { ...photo, audience } : photo)))
          }
        />
      ) : null}
      {editing?.kind === "remove" ? (
        <RemoveDialog
          photo={editing.photo}
          onClose={() => setEditing(null)}
          onRemoved={() => {
            update((current) => current.filter((photo) => photo.id !== editing.photo.id));
            show(t("removed"));
          }}
        />
      ) : null}
    </div>
  );
}

function Label({ tone, children }: { tone?: "danger"; children: React.ReactNode }) {
  return (
    <span className={cn("rounded-xs bg-obsidian/85 px-2 py-1 leading-none text-ivory", tone === "danger" && "text-danger")}>
      {children}
    </span>
  );
}

function AudienceLabel({ audience }: { audience: Audience }) {
  const v = useTranslations("vocabulary.audience");
  return <Label>{v(audience)}</Label>;
}

function DescribeDialog({ photo, onClose, onSaved }: { photo: OwnPhoto; onClose: () => void; onSaved: (alt: string) => void }) {
  const t = useTranslations("profile.photos");
  const c = useTranslations("common.actions");
  const { onSubmit, pending, fields } = useAction(setPhotoDescription, {
    onSuccess: ({ alt }) => {
      onSaved(alt);
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t("describeTitle")} description={t("describeBody")}>
      <form onSubmit={onSubmit} className="grid gap-6">
        <input type="hidden" name="id" value={photo.id} />
        <Field label={t("describeLabel")} error={fields.alt}>
          <Textarea name="alt" defaultValue={photo.alt} limit={limits.photoDescription} autoFocus />
        </Field>
        <Button type="submit" pending={pending} width="full">
          {c("save")}
        </Button>
      </form>
    </Dialog>
  );
}

function VisibilityDialog({ photo, onClose, onSaved }: {
  photo: OwnPhoto;
  onClose: () => void;
  onSaved: (audience: Audience) => void;
}) {
  const t = useTranslations("profile.photos");
  const v = useTranslations("vocabulary");
  const { run, pending } = useAction(setPhotoAudience, { toast: true });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t("visibility")}>
      <div className="-mt-2" role="radiogroup" aria-label={t("visibility")}>
        {audiences.map((audience) => (
          <ChoiceCard
            key={audience}
            name={`audience-${photo.id}`}
            value={audience}
            defaultChecked={photo.audience === audience}
            disabled={pending}
            onChange={() => {
              run({ id: photo.id, audience });
              onSaved(audience);
            }}
            title={v(`audience.${audience}`)}
            detail={v(`audienceDetail.${audience}`)}
          />
        ))}
      </div>
    </Dialog>
  );
}

function RemoveDialog({ photo, onClose, onRemoved }: { photo: OwnPhoto; onClose: () => void; onRemoved: () => void }) {
  const t = useTranslations("profile.photos");
  const { run, pending } = useAction(deletePhoto, {
    toast: true,
    onSuccess: () => {
      onRemoved();
      onClose();
    },
  });
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("removeTitle")}
      description={t("removeBody")}
      confirm={t("remove")}
      tone="danger"
      pending={pending}
      onConfirm={() => run({ id: photo.id })}
    />
  );
}
