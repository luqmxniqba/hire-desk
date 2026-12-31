"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/components/ui/use-action";
import { limits } from "@/lib/vocabulary";
import { saveNote } from "./actions";

export function PrivateNote({ person, note }: { person: string; note: string }) {
  const t = useTranslations("profile.view");
  const show = useToast();
  const { onSubmit, pending, error, fields } = useAction(saveNote, { onSuccess: () => show(t("noteSaved")) });
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <input type="hidden" name="person" value={person} />
      <Field label={t("note")} hint={t("noteHint")} error={fields.note ?? error ?? undefined}>
        <Textarea name="note" defaultValue={note} limit={limits.privateNote} />
      </Field>
      <Button type="submit" variant="outline" size="sm" pending={pending} className="justify-self-start">
        {t("noteSave")}
      </Button>
    </form>
  );
}
