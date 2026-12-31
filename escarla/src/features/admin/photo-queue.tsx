"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/ui/use-action";
import { openPhotographs, reviewPhoto } from "./actions";
import { ChoiceField, StaffDialog } from "./forms";
import { photoReasons } from "./labels";

export type WaitingPhoto = { id: string; veil: string; alt: string; who: ReactNode; twin: ReactNode; waiting: ReactNode };

/** Photographs waiting for somebody. Opening the queue is one recorded act; each decision is another. */
export function PhotoQueue({ photos }: { photos: WaitingPhoto[] }) {
  const [urls, setUrls] = useState<Record<string, string> | null>(null);
  const { run, pending } = useAction(openPhotographs, { toast: true, onSuccess: setUrls });
  return (
    <>
      {urls ? null : (
        <div className="mb-8 flex flex-wrap items-center gap-x-6 gap-y-3">
          <Button pending={pending} onClick={() => run({ photos: photos.map(({ id }) => id), reason: "Photograph review" })}>
            Begin the review
          </Button>
          <p className="type-small text-muted">Uncovers these pictures for five minutes and records that you opened them.</p>
        </div>
      )}
      <ul className="grid gap-x-8 gap-y-12 sm:grid-cols-2 xl:grid-cols-3">
        {photos.map((photo) => (
          <li key={photo.id} className="min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={urls?.[photo.id] ?? photo.veil} alt={urls?.[photo.id] ? photo.alt || "The member hasn’t described it" : "Covered photograph"} className="aspect-4/5 w-full bg-sunk object-cover" />
            <div className="mt-3 flex items-baseline justify-between gap-4">
              {photo.who}
              {photo.waiting}
            </div>
            {photo.twin}
            {urls ? <Decide id={photo.id} /> : null}
          </li>
        ))}
      </ul>
    </>
  );
}

function Decide({ id }: { id: string }) {
  const router = useRouter();
  const { run, pending } = useAction(reviewPhoto, { toast: true, onSuccess: () => router.refresh() });
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <Button size="sm" pending={pending} onClick={() => run({ photo: id, decision: "approve" })}>
        Approve
      </Button>
      <StaffDialog label="Decline" title="Decline this photograph" description="Only the member will be able to see it. They’re told why, in their own language." action={reviewPhoto} values={{ photo: id, decision: "decline" }} confirm="Decline it" tone="danger" done="Declined.">
        <ChoiceField name="why" label="Why" empty="Choose one" options={Object.entries(photoReasons)} />
      </StaffDialog>
    </div>
  );
}
