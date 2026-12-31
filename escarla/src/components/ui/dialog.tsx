"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { AlertDialog, Dialog as Primitive } from "radix-ui";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Button } from "./button";

const overlay =
  "fixed inset-0 z-50 bg-scrim data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out";

/** A sheet from the bottom of a phone, a quiet panel in the middle of anything larger. */
const panel = [
  "fixed inset-x-0 bottom-0 z-50 max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-xl bg-raised text-ink shadow-float",
  "px-5 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] outline-none",
  "data-[state=open]:animate-sheet-in data-[state=closed]:animate-sheet-out",
  "sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[min(34rem,calc(100vw-3rem))] sm:-translate-x-1/2 sm:-translate-y-1/2",
  "sm:rounded-md sm:p-9 sm:data-[state=open]:animate-fade-in sm:data-[state=closed]:animate-fade-out",
];

export function Dialog({
  open, onOpenChange, trigger, title, description, className, children,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const t = useTranslations("common.actions");
  return (
    <Primitive.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <Primitive.Trigger asChild>{trigger}</Primitive.Trigger> : null}
      <Primitive.Portal>
        <Primitive.Overlay className={overlay} />
        <Primitive.Content
          data-tone="paper"
          className={cn(panel, className)}
          {...(description ? {} : { "aria-describedby": undefined })}
        >
          <div className="flex items-start justify-between gap-6">
            <Primitive.Title className="type-title">{title}</Primitive.Title>
            <Primitive.Close className="-me-2 -mt-2 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:text-ink" aria-label={t("close")}>
              <X className="size-5" strokeWidth={1.5} />
            </Primitive.Close>
          </div>
          {description ? (
            <Primitive.Description className="mt-2 text-[0.9375rem] text-muted">{description}</Primitive.Description>
          ) : null}
          <div className="mt-6">{children}</div>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

export const DialogClose = Primitive.Close;

/** For anything that cannot be undone, or that changes who can reach whom. */
export function ConfirmDialog({
  open, onOpenChange, trigger, title, description, confirm, tone = "primary", pending, onConfirm, children,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactNode;
  title: ReactNode;
  description: ReactNode;
  confirm: ReactNode;
  tone?: "primary" | "danger";
  pending?: boolean;
  onConfirm: () => void;
  children?: ReactNode;
}) {
  const t = useTranslations("common.actions");
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger> : null}
      <AlertDialog.Portal>
        <AlertDialog.Overlay className={overlay} />
        <AlertDialog.Content data-tone="paper" className={cn(panel)}>
          <AlertDialog.Title className="type-title">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-3 text-muted">{description}</AlertDialog.Description>
          {children ? <div className="mt-6">{children}</div> : null}
          <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <AlertDialog.Cancel asChild>
              <Button variant="outline">{t("cancel")}</Button>
            </AlertDialog.Cancel>
            <Button variant={tone} pending={pending} onClick={onConfirm}>
              {confirm}
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
