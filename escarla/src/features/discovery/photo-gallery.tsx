"use client";

import { ArrowLeft, ArrowRight, Flag, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Dialog as Primitive } from "radix-ui";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { MemberPhoto, type PhotoView } from "@/components/ui/member-photo";
import { cn } from "@/lib/cn";
import { useDecisions } from "./decisions";
import type { Somebody } from "./person";

type Shown = PhotoView & { width: number; height: number };
const Context = createContext<(id: string) => void>(() => undefined);

/**
 * Lets any photograph on a profile open full screen, and lets a reader page through the rest from
 * there. Veiled photographs stay out of it: there is nothing to enlarge.
 */
export function PhotoGallery({ person, photos, reportable, children }: {
  person: Somebody;
  photos: Shown[];
  reportable: boolean;
  children: ReactNode;
}) {
  const clear = useMemo(() => photos.filter((photo) => photo.access === "clear"), [photos]);
  const [open, setOpen] = useState<number | null>(null);
  const show = useCallback((id: string) => {
    const index = clear.findIndex((photo) => photo.id === id);
    if (index >= 0) setOpen(index);
  }, [clear]);
  return (
    <Context value={show}>
      {children}
      {open === null ? null : (
        <Viewer person={person} photos={clear} start={open} reportable={reportable} onClose={() => setOpen(null)} />
      )}
    </Context>
  );
}

function Viewer({ person, photos, start, reportable, onClose }: {
  person: Somebody;
  photos: Shown[];
  start: number;
  reportable: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("app.photo");
  const view = useTranslations("profile.view");
  const decide = useDecisions();
  const strip = useRef<HTMLUListElement>(null);
  const [index, setIndex] = useState(start);
  const last = photos.length - 1;

  const go = (to: number, behavior: ScrollBehavior = "smooth") => {
    const element = strip.current;
    element?.scrollTo({ left: Math.min(last, Math.max(0, to)) * element.clientWidth, behavior });
  };
  useEffect(() => {
    const element = strip.current;
    if (!element) return;
    element.scrollTo({ left: start * element.clientWidth, behavior: "instant" });
    const settle = () => setIndex(Math.round(element.scrollLeft / Math.max(1, element.clientWidth)));
    element.addEventListener("scroll", settle, { passive: true });
    return () => element.removeEventListener("scroll", settle);
  }, [start]);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowRight") go(index + 1);
    else if (event.key === "ArrowLeft") go(index - 1);
    else return;
    event.preventDefault();
  };

  const round = "grid size-12 place-items-center rounded-full border border-ivory/35 bg-obsidian/60 text-ivory transition-colors hover:border-ivory disabled:opacity-25";
  const photo = photos[index];
  return (
    <Primitive.Root open onOpenChange={(open) => !open && onClose()}>
      <Primitive.Portal>
        <Primitive.Content
          data-tone="ink"
          aria-describedby={undefined}
          onKeyDown={onKeyDown}
          className="fixed inset-0 z-50 flex flex-col bg-obsidian text-ivory outline-none data-[state=open]:animate-fade-in"
        >
          <div className="flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 sm:px-8">
            <Primitive.Title className="font-display text-[1.25rem]">{person.name}</Primitive.Title>
            <p aria-live="polite" className="figures-tabular type-small text-ivory/80">
              {t("of", { index: index + 1, count: photos.length })}
            </p>
            <Primitive.Close aria-label={t("close")} className="-me-2 grid size-11 place-items-center rounded-full">
              <X aria-hidden className="size-6" strokeWidth={1.25} />
            </Primitive.Close>
          </div>
          <ul ref={strip} className="scrollbar-none flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-contain">
            {photos.map((item, position) => (
              <li key={item.id} inert={position !== index} className="grid h-full w-full shrink-0 snap-center snap-always place-items-center px-4 sm:px-20">
                {/* The picture is drawn whole here, never cropped. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/media/photo/${item.id}?size=l`}
                  alt={item.alt}
                  width={item.width}
                  height={item.height}
                  loading={Math.abs(position - start) <= 1 ? "eager" : "lazy"}
                  draggable={false}
                  className="max-h-full w-auto object-contain"
                />
              </li>
            ))}
          </ul>
          <div className="flex min-h-20 items-center justify-between gap-6 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-8">
            <p className="type-small max-w-xl text-ivory/80">{photo?.alt}</p>
            <div className="flex shrink-0 items-center gap-3">
              {reportable && photo ? (
                <button
                  type="button"
                  aria-label={view("reportPhoto")}
                  title={view("reportPhoto")}
                  className={round}
                  onClick={() => {
                    onClose();
                    decide.report(person, { kind: "photo", photo: photo.id });
                  }}
                >
                  <Flag aria-hidden className="size-[1.125rem]" strokeWidth={1.5} />
                </button>
              ) : null}
              <button type="button" aria-label={t("previous")} className={cn(round, "hidden sm:grid")} disabled={index === 0} onClick={() => go(index - 1)}>
                <ArrowLeft aria-hidden className="size-5" strokeWidth={1.5} />
              </button>
              <button type="button" aria-label={t("next")} className={cn(round, "hidden sm:grid")} disabled={index === last} onClick={() => go(index + 1)}>
                <ArrowRight aria-hidden className="size-5" strokeWidth={1.5} />
              </button>
            </div>
          </div>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

/** A photograph set into the page. A clear one is a button that opens it; a veiled one just sits there. */
export function ProfilePhoto({ photo, number, sizes, priority, className }: {
  photo: PhotoView;
  number: number;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  const t = useTranslations("profile.view");
  const show = use(Context);
  if (photo.access !== "clear") return <MemberPhoto photo={photo} sizes={sizes} className={className} />;
  return (
    <button type="button" onClick={() => show(photo.id)} className={cn("group relative block w-full cursor-zoom-in", className)}>
      <MemberPhoto photo={photo} sizes={sizes} priority={priority} className="size-full" imageClassName="transition-transform duration-700 ease-settle group-hover:scale-[1.01]" />
      <span className="sr-only">{t("openPhoto", { number })}</span>
    </button>
  );
}
