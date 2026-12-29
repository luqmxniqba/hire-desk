"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, type ReactNode } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/components/ui/use-action";
import { Link, useRouter } from "@/i18n/navigation";
import type { ActionResult } from "@/lib/result";
import type { Draft } from "./data";
import {
  editAbout, editIdentity, editIntentions, editInterests, editPlace, editTone, editVisibility, editWords,
} from "./editor-actions";
import {
  AboutFields, IdentityFields, IntentionFields, InterestFields, PlaceFields, ToneField, VisibilityFields, type AreaOption,
} from "./fields";
import { PhotoManager } from "./photo-manager";
import type { ProfileSection } from "./sections";
import { WordsFields } from "./words-fields";

/** Saves, says so, and goes back to the list. Nothing typed is lost if something needs correcting. */
function EditorForm({ action, children }: {
  action: (input?: FormData | Record<string, unknown>) => Promise<ActionResult<unknown>>;
  children: (errors: Record<string, string>) => ReactNode;
}) {
  const t = useTranslations("profile.editor");
  const c = useTranslations("common.actions");
  const router = useRouter();
  const show = useToast();
  const form = useRef<HTMLFormElement>(null);
  const { onSubmit, pending, error, fields } = useAction(action, {
    onSuccess: () => {
      show(t("saved"));
      router.push("/profile");
      router.refresh();
    },
  });
  useEffect(() => {
    if (!error) return;
    const target = form.current?.querySelector<HTMLElement>("[aria-invalid=true], [role=alert]");
    target?.scrollIntoView({ block: "center", behavior: "smooth" });
    if (target?.matches("input, textarea, select")) target.focus({ preventScroll: true });
  }, [error, fields]);
  return (
    <form ref={form} onSubmit={onSubmit} noValidate>
      {error ? <Notice tone="danger" role="alert" className="mb-9">{error}</Notice> : null}
      {children(fields)}
      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 mt-12 flex items-center gap-7 border-t border-line bg-canvas py-4 lg:bottom-0">
        <Button type="submit" pending={pending} className="min-w-36">{c("save")}</Button>
        <ButtonLink href="/profile" variant="quiet">{c("cancel")}</ButtonLink>
      </div>
    </form>
  );
}

export type EditorDraft = Omit<Draft, "consents" | "discreet" | "emailMatches" | "emailMessages" | "privacy">;

export function SectionEditor({ section, draft, areas, unit, promptLimit, photoLimit, tones }: {
  section: ProfileSection;
  draft: EditorDraft;
  areas: AreaOption[];
  unit: "miles" | "kilometres";
  promptLimit: number;
  photoLimit: number;
  tones: boolean;
}) {
  const t = useTranslations("profile.editor");
  const c = useTranslations("common.actions");
  const d = useTranslations("discover.filters");
  switch (section) {
    case "photographs":
      return (
        <>
          <PhotoManager photos={draft.photos} limit={photoLimit} />
          <ButtonLink href="/profile" className="mt-12 min-w-36">{c("done")}</ButtonLink>
        </>
      );
    case "words":
      return <EditorForm action={editWords}>{(errors) => <WordsFields value={draft} promptLimit={promptLimit} errors={errors} />}</EditorForm>;
    case "about":
      return <EditorForm action={editAbout}>{(errors) => <AboutFields value={draft} errors={errors} />}</EditorForm>;
    case "identity":
      return <EditorForm action={editIdentity}>{(errors) => <IdentityFields value={draft} errors={errors} />}</EditorForm>;
    case "intentions":
      return <EditorForm action={editIntentions}>{(errors) => <IntentionFields value={draft} errors={errors} />}</EditorForm>;
    case "place":
      return <EditorForm action={editPlace}>{(errors) => <PlaceFields value={draft} areas={areas} unit={unit} errors={errors} />}</EditorForm>;
    case "interests":
      return <EditorForm action={editInterests}>{(errors) => <InterestFields value={draft} errors={errors} />}</EditorForm>;
    case "tone":
      return (
        <EditorForm action={editTone}>
          {() => (
            <>
              <ToneField value={draft.tone} locked={!tones} />
              {tones ? null : (
                <Link href="/settings/membership" className="mt-4 inline-flex min-h-11 items-center underline underline-offset-4">
                  {d("lockedAction")}
                </Link>
              )}
            </>
          )}
        </EditorForm>
      );
    case "visibility":
      return (
        <EditorForm action={editVisibility}>
          {(errors) => (
            <>
              <p className="mb-8 max-w-prose text-muted">{t("visibilityHint")}</p>
              <VisibilityFields value={draft.audience} errors={errors} />
            </>
          )}
        </EditorForm>
      );
  }
}
