"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/field";
import { useAction } from "@/components/ui/use-action";
import { useFormat } from "@/i18n/format";
import { cn } from "@/lib/cn";
import { openEvidence, openPhotographs, readHeld, revealContact, reviewPhoto, takeDown } from "./actions";
import { ChoiceField, FormError, ReasonField, StaffDialog, TickField } from "./forms";
import { photoReasons } from "./labels";

/** Asks why before showing anything. The reason and the time go in the audit log before the answer comes back. */
function Ask({ note, confirm, onSubmit, pending, error, fields }: { note: string; confirm: string; onSubmit: React.FormEventHandler<HTMLFormElement>; pending: boolean; error: string | null; fields: Record<string, string> }) {
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6">
      <Field label="Why do you need to see it?" hint={note} error={fields.reason}>
        <Textarea name="reason" limit={1000} />
      </Field>
      <FormError error={error} fields={fields} />
      <Button type="submit" pending={pending} className="justify-self-start">
        {confirm}
      </Button>
    </form>
  );
}

const recorded = "Your name, this reason and the time are kept in the audit log.";

/** A picture that stays blurred until the reviewer decides to look. */
export function Blurred({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [clear, setClear] = useState(false);
  return (
    <button type="button" onClick={() => setClear((value) => !value)} aria-pressed={clear} className={cn("relative block w-full overflow-hidden bg-sunk text-start", className)}>
      {/* Served once, privately, and never cached: the image component would do the opposite. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={clear ? alt : ""} className={cn("size-full object-cover transition-[filter] duration-300", !clear && "scale-110 blur-2xl")} />
      <span className={cn("type-small absolute inset-x-0 bottom-0 bg-obsidian/75 px-3 py-2 text-ivory", clear && "opacity-0")}>{clear ? "Blur again" : "Blurred. Select to look."}</span>
    </button>
  );
}

export function EvidenceButton({ report }: { report: string }) {
  const [open, setOpen] = useState(false);
  const [evidence, setEvidence] = useState<{ lines: { at: string; from: string; reported?: boolean; text: string }[]; picture: string | null } | null>(null);
  const format = useFormat();
  const { onSubmit, pending, error, fields, reset } = useAction(openEvidence, { onSuccess: setEvidence });
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setEvidence(null);
          reset();
        }
      }}
      trigger={<Button variant="outline" size="sm">Open the evidence</Button>}
      title="Evidence"
      description={evidence ? "A sealed copy, kept with the report. It can’t be changed." : undefined}
      className="sm:w-[min(40rem,calc(100vw-3rem))]"
    >
      {evidence ? (
        <div className="grid gap-6">
          {evidence.lines.length > 0 ? (
            <ol className="grid gap-4">
              {evidence.lines.map((line, index) => (
                <li key={index} className={cn("border-s-2 ps-4", line.reported ? "border-danger" : "border-line")}>
                  <p className="type-caption text-muted">
                    {line.from === "reporter" ? "The person who reported" : "The person reported"}, {format.dateTime(new Date(line.at), "moment")}
                    {line.reported ? <span className="ms-2 font-medium text-danger">Reported</span> : null}
                  </p>
                  <p className="mt-1 whitespace-pre-line [overflow-wrap:anywhere]">{line.text || "A picture"}</p>
                </li>
              ))}
            </ol>
          ) : null}
          {evidence.picture ? <Blurred src={evidence.picture} alt="The reported picture" className="max-h-[28rem]" /> : null}
          {evidence.lines.length === 0 && !evidence.picture ? <p className="text-muted">No copy was kept with this report. It was about the profile as a whole.</p> : null}
          <p className="type-caption text-muted">Don’t copy, photograph or forward any of this.</p>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="grid gap-6">
          <input type="hidden" name="report" value={report} />
          <Field label="Why do you need to see it?" hint={recorded} error={fields.reason}>
            <Textarea name="reason" limit={1000} />
          </Field>
          <FormError error={error} fields={fields} />
          <Button type="submit" pending={pending} className="justify-self-start">Open</Button>
        </form>
      )}
    </Dialog>
  );
}

/** The words of a message that was stopped before it arrived. */
export function HeldText({ message }: { message: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const { run, pending, error, fields, reset } = useAction(readHeld, { onSuccess: (data) => setText(data.text) });
  if (text !== null) {
    return <blockquote className="max-w-prose whitespace-pre-line border-s-2 border-ornament ps-4 [overflow-wrap:anywhere]">{text || "This message can’t be opened any more."}</blockquote>;
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
      trigger={<Button variant="outline" size="sm">Read the message</Button>}
      title="Read the message"
    >
      <Ask
        note={recorded}
        confirm="Read it"
        pending={pending}
        error={error}
        fields={fields}
        onSubmit={(event) => {
          event.preventDefault();
          run({ message, reason: String(new FormData(event.currentTarget).get("reason") ?? "") });
        }}
      />
    </Dialog>
  );
}

export function ContactDetails({ member }: { member: string }) {
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<{ email: string; birthDate: string | null } | null>(null);
  const format = useFormat();
  const { run, pending, error, fields, reset } = useAction(revealContact, { onSuccess: setFound });
  if (found) {
    return (
      <dl className="grid gap-1">
        <div><dt className="sr-only">Email</dt><dd className="[overflow-wrap:anywhere]">{found.email}</dd></div>
        <div><dt className="sr-only">Date of birth</dt><dd>{found.birthDate ? `Born ${format.dateTime(new Date(`${found.birthDate}T12:00:00Z`), "day")}` : "No date of birth given yet"}</dd></div>
      </dl>
    );
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
      trigger={<Button variant="quiet" size="sm" className="h-auto py-1">Show email and date of birth</Button>}
      title="Email and date of birth"
      description="Most work can be done without these."
    >
      <Ask
        note={recorded}
        confirm="Show them"
        pending={pending}
        error={error}
        fields={fields}
        onSubmit={(event) => {
          event.preventDefault();
          run({ member, reason: String(new FormData(event.currentTarget).get("reason") ?? "") });
        }}
      />
    </Dialog>
  );
}

export type StaffPhoto = { id: string; veil: string; alt: string; status: "pending" | "approved" | "rejected"; audience: "everyone" | "connections" | "hidden" };
const audience = { everyone: "", connections: "Connections only", hidden: "Hidden" } as const;

/** For an intimate picture that somebody in it never agreed to: it goes from everywhere, and stays gone. `always` when they asked. */
export function Everywhere({ always = false, defaultChecked = false }: { always?: boolean; defaultChecked?: boolean }) {
  if (always) return <p>Every copy on Escarla comes down with it, and it can’t be uploaded again. Whoever asked is told straight away.</p>;
  return (
    <div>
      <TickField name="everywhere" defaultChecked={defaultChecked} label="Take down every copy on Escarla, and stop it being uploaded again" />
      <p className="type-small ms-7 text-muted">For an intimate picture of somebody who never agreed to it being here. Whoever put it up can’t see it any more either.</p>
    </div>
  );
}

/**
 * Every photograph on an account, as blurred shapes until somebody says why they need to look. With
 * a `report` that came without a picture, taking one down also says that this is the one it meant.
 */
export function MemberPhotographs({ photos, mayOpen, report, children }: { photos: StaffPhoto[]; mayOpen: boolean; report?: string; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const { run, pending, error, fields, reset } = useAction(openPhotographs, {
    onSuccess: (data) => {
      setUrls(data);
      setOpen(false);
    },
  });
  return (
    <div>
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
        {photos.map((photo) => (
          <li key={photo.id}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={urls[photo.id] ?? photo.veil} alt={urls[photo.id] ? photo.alt || "No description" : "Covered photograph"} className="aspect-4/5 w-full bg-sunk object-cover" />
            <p className="type-caption mt-1 text-muted">
              {[photo.status === "pending" ? "Waiting for review" : photo.status === "rejected" ? "Not shown" : "", audience[photo.audience]].filter(Boolean).join(", ") || " "}
            </p>
            {urls[photo.id] && photo.status === "approved" ? (
              <StaffDialog
                label="Take down"
                variant="quiet"
                className="h-auto py-1"
                title="Take this photograph down"
                description="Nobody else will be able to see it. They’re told why, in their own language, and can appeal."
                {...(report ? { action: takeDown, values: { report, photo: photo.id, kind: "photo" } } : { action: reviewPhoto, values: { photo: photo.id, decision: "decline" } })}
                confirm="Take it down"
                tone="danger"
                done="It’s no longer shown."
              >
                <ChoiceField name="why" label="What they will read" empty="Choose one" options={Object.entries(photoReasons)} />
                {report ? (
                  <>
                    <Everywhere always />
                    <ReasonField label="Your reasons" hint="For colleagues and the audit log. The member never sees this." />
                  </>
                ) : null}
              </StaffDialog>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-3">
        {mayOpen && Object.keys(urls).length === 0 ? (
          <Dialog
            open={open}
            onOpenChange={(next) => {
              setOpen(next);
              if (!next) reset();
            }}
            trigger={<Button variant="outline" size="sm">Look at the photographs</Button>}
            title="Look at the photographs"
          >
            <Ask
              note={recorded}
              confirm="Open them"
              pending={pending}
              error={error}
              fields={fields}
              onSubmit={(event) => {
                event.preventDefault();
                run({ photos: photos.map(({ id }) => id), reason: String(new FormData(event.currentTarget).get("reason") ?? "") });
              }}
            />
          </Dialog>
        ) : null}
        {children}
      </div>
    </div>
  );
}
