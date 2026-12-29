"use client";

import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/components/ui/use-action";
import type { Somebody } from "@/features/discovery/person";
import { block, endConnection } from "./actions";

type Props = {
  person: Pick<Somebody, "id" | "name">;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone?: () => void;
};

/** Blocking hides two people from each other completely, at once, and tells nobody. */
export function BlockDialog({ person, open, onOpenChange, onDone }: Props) {
  const t = useTranslations("profile.block");
  const show = useToast();
  const { run, pending } = useAction(block, {
    toast: true,
    onSuccess: () => {
      onOpenChange(false);
      show(t("done", { name: person.name }));
      onDone?.();
    },
  });
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("title", { name: person.name })}
      description={t("body")}
      confirm={t("confirm")}
      tone="danger"
      pending={pending}
      onConfirm={() => run({ person: person.id })}
    />
  );
}

/** Ending a connection closes the conversation for both, without blocking anyone. */
export function EndDialog({ person, open, onOpenChange, onDone }: Props) {
  const t = useTranslations("profile.end");
  const show = useToast();
  const { run, pending } = useAction(endConnection, {
    toast: true,
    onSuccess: () => {
      onOpenChange(false);
      show(t("done"));
      onDone?.();
    },
  });
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("body", { name: person.name })}
      confirm={t("confirm")}
      tone="danger"
      pending={pending}
      onConfirm={() => run({ person: person.id })}
    />
  );
}
