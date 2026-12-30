"use client";

import { askForCheck } from "./actions";
import { ReasonField, StaffDialog } from "./forms";

/** Settles a doubt about somebody's age or face, without anyone here ever asking for a document. */
export function AskForCheck({ member, name, caseId }: { member: string; name: string; caseId?: string }) {
  return (
    <StaffDialog
      label="Ask for an identity check"
      title={`Ask ${name} for an identity check`}
      description="Any earlier check stops counting now. Until there’s an answer they’re out of Discover and can’t like or write to anyone. They’re told that we need to be sure of their age and identity, and not that anyone has reported them."
      action={askForCheck}
      values={{ member, ...(caseId ? { case: caseId } : {}) }}
      confirm="Ask for it"
      done="They’ve been asked."
    >
      <ReasonField label="Your reasons" hint="For colleagues and the audit log. The member never sees this." />
    </StaffDialog>
  );
}
