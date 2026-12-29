"use client";

import { useTranslations } from "next-intl";
import { createContext, use, useCallback, useMemo, useState, type ReactNode } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/field";
import type { PhotoView } from "@/components/ui/member-photo";
import { useToast } from "@/components/ui/toast";
import { BlockDialog } from "@/features/safety/part-dialogs";
import { ReportDialog } from "@/features/safety/report-dialog";
import type { ReportSource } from "@/features/safety/source";
import { Link, useRouter } from "@/i18n/navigation";
import type { ActionResult } from "@/lib/result";
import { limits } from "@/lib/vocabulary";
import * as actions from "./actions";
import { MatchMoment } from "./match-moment";
import type { Somebody } from "./person";

export type Me = { name: string; photo: PhotoView | null; verified: boolean; notes: boolean };

/** What has been decided about someone since the page was drawn. */
export type Mark = { liked?: boolean; passed?: boolean; saved?: boolean; gone?: boolean };

type Decide = {
  marks: Record<string, Mark>;
  /** Resolves to whether it went through. A problem with the note goes to `onNote`, to be corrected. */
  like: (person: Somebody, note?: string, onNote?: (problem: string) => void) => Promise<boolean>;
  unlike: (person: Somebody) => void;
  pass: (person: Somebody) => void;
  unpass: (person: Somebody) => void;
  save: (person: Somebody, saved: boolean) => void;
  /** Asks first, with room for a note where the membership includes one. */
  askLike: (person: Somebody) => void;
  report: (person: Somebody, source?: ReportSource) => void;
  block: (person: Somebody) => void;
};

const Context = createContext<Decide | null>(null);

/**
 * One place for everything a member can decide about another person, so a like behaves the same on
 * a card, in the immersive view and on a profile. Decisions show at once and are taken back if
 * the server refuses.
 */
export function Decisions({ me, children }: { me: Me; children: ReactNode }) {
  const t = useTranslations("profile.like");
  const view = useTranslations("profile.view");
  const c = useTranslations("common");
  const membership = useTranslations("discover.filters");
  const show = useToast();
  const router = useRouter();
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [match, setMatch] = useState<{ person: Somebody; conversation: string } | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [asking, setAsking] = useState<{ person: Somebody; problem?: string; sending?: boolean } | null>(null);
  const [reporting, setReporting] = useState<{ person: Somebody; source: ReportSource } | null>(null);
  const [blocking, setBlocking] = useState<Somebody | null>(null);

  const mark = useCallback(
    (person: Somebody, change: Mark) =>
      setMarks((current) => ({ ...current, [person.id]: { ...current[person.id], ...change } })),
    [],
  );

  const attempt = useCallback(
    async <T,>(
      work: Promise<ActionResult<T>>,
      undo: () => void,
      onNote?: (problem: string) => void,
    ): Promise<{ data: T } | null> => {
      const result = await work.catch(
        (): ActionResult<T> => ({ ok: false, code: "unexpected", error: navigator.onLine ? c("error.title") : c("offline.title") }),
      );
      if (result.ok) return { data: result.data };
      undo();
      if (onNote && result.fields?.note) onNote(result.fields.note);
      else if (result.code === "verification_required") setVerifying(true);
      else if (result.code === "like_limit") {
        show(result.error, { action: { label: membership("lockedAction"), run: () => router.push("/settings/membership") } });
      } else show(result.error, { tone: "danger" });
      return null;
    },
    [c, membership, router, show],
  );

  const value = useMemo<Decide>(() => {
    const unlike = (person: Somebody) => {
      mark(person, { liked: false });
      void attempt(actions.unlike({ person: person.id }), () => mark(person, { liked: true })).then(
        (done) => done && show(t("withdrawn")),
      );
    };
    const unpass = (person: Somebody) => {
      mark(person, { passed: false });
      void attempt(actions.unpass({ person: person.id }), () => mark(person, { passed: true }));
    };
    return {
      marks,
      async like(person, note = "", onNote) {
        if (!me.verified) {
          setVerifying(true);
          return false;
        }
        mark(person, { liked: true, passed: false });
        const done = await attempt(
          actions.like({ person: person.id, note }),
          () => mark(person, { liked: false }),
          onNote,
        );
        if (!done) return false;
        const { matched, conversation, left } = done.data;
        if (matched && conversation) setMatch({ person, conversation });
        else {
          const sent = left <= 3 ? `${t("sent")} ${t("left", { count: left })}.` : t("sent");
          show(sent, { action: { label: c("actions.undo"), run: () => unlike(person) } });
        }
        return true;
      },
      unlike,
      pass(person) {
        mark(person, { passed: true });
        void attempt(actions.pass({ person: person.id }), () => mark(person, { passed: false })).then((done) => {
          if (done) show(view("passed", { name: person.name }), { action: { label: c("actions.undo"), run: () => unpass(person) } });
        });
      },
      unpass,
      save(person, saved) {
        mark(person, { saved });
        void attempt(actions.save({ person: person.id, saved }), () => mark(person, { saved: !saved }));
      },
      askLike: (person) => (me.verified ? setAsking({ person }) : setVerifying(true)),
      report: (person, source = { kind: "profile" }) => setReporting({ person, source }),
      block: setBlocking,
    };
  }, [attempt, c, mark, marks, me.verified, show, t, view]);

  return (
    <Context value={value}>
      {children}

      <Dialog
        open={asking !== null}
        onOpenChange={(open) => !open && setAsking(null)}
        title={asking ? t("title", { name: asking.person.name }) : ""}
        description={t("body")}
      >
        <form
          className="grid gap-6"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!asking) return;
            const { person } = asking;
            const note = new FormData(event.currentTarget).get("note");
            setAsking({ person, sending: true });
            let problem: string | undefined;
            await value.like(person, typeof note === "string" ? note : "", (reason) => (problem = reason));
            setAsking(problem ? { person, problem } : null);
          }}
        >
          {me.notes ? (
            <Field label={t("noteLabel")} hint={t("noteHint")} error={asking?.problem} optional>
              <Textarea name="note" limit={limits.likeNote} className="min-h-16" />
            </Field>
          ) : (
            <p className="type-small border-t border-line pt-4 text-muted">
              {t("noteLocked")}{" "}
              <Link href="/settings/membership" className="text-ink underline underline-offset-4">
                {membership("lockedAction")}
              </Link>
            </p>
          )}
          <Button type="submit" width="full" pending={asking?.sending}>{t("send")}</Button>
        </form>
      </Dialog>

      <Dialog open={verifying} onOpenChange={setVerifying} title={t("verifyTitle")} description={t("verifyBody")}>
        <ButtonLink href="/welcome/verify" width="full">{t("verifyAction")}</ButtonLink>
      </Dialog>

      {reporting ? (
        <ReportDialog
          open
          person={reporting.person}
          source={reporting.source}
          onOpenChange={(open) => !open && setReporting(null)}
          onBlocked={() => mark(reporting.person, { gone: true })}
        />
      ) : null}
      {blocking ? (
        <BlockDialog
          open
          person={blocking}
          onOpenChange={(open) => !open && setBlocking(null)}
          onDone={() => mark(blocking, { gone: true })}
        />
      ) : null}
      {match ? <MatchMoment me={me} person={match.person} conversation={match.conversation} onClose={() => setMatch(null)} /> : null}
    </Context>
  );
}

export function useDecisions(): Decide {
  const decide = use(Context);
  if (!decide) throw new Error("useDecisions needs <Decisions> above it");
  return decide;
}
