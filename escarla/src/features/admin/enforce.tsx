"use client";

import { useState } from "react";
import type { ReportCategory } from "@/server/db/types.generated";
import { enforce } from "./actions";
import { ChoiceField, ReasonField, StaffDialog, TextField } from "./forms";
import { categories } from "./labels";

const kinds = {
  warning: ["Give a warning", "They can carry on. It stays on their record."],
  restriction: ["Limit the account", "They can read and contact Support, but not like, message or be introduced."],
  suspension: ["Suspend the account", "They can’t use Escarla until the date you choose. They can still appeal."],
  ban: ["Close the account", "They can’t come back with the same address. Any membership stops renewing. They can still appeal."],
} as const;

/** One form for every decision about an account. The member reads the message; only staff see the reason. */
export function EnforceDialog({
  member, name, language, caseId, category, mayOnlyWarn,
}: {
  member: string;
  name: string;
  /** The language they use Escarla in, because they have to be able to read the decision. */
  language: string;
  caseId?: string;
  category?: ReportCategory;
  mayOnlyWarn: boolean;
}) {
  const [kind, setKind] = useState<keyof typeof kinds>("warning");
  const offered = (Object.keys(kinds) as (keyof typeof kinds)[]).filter((key) => key === "warning" || !mayOnlyWarn);
  return (
    <StaffDialog
      label={mayOnlyWarn ? "Give a warning" : "Act on the account"}
      variant="primary"
      title={`A decision about ${name}`}
      action={enforce}
      values={{ member, ...(caseId ? { case: caseId } : {}) }}
      confirm={kinds[kind][0]}
      tone={kind === "ban" || kind === "suspension" ? "danger" : "primary"}
      done="Decision recorded, and the member has been told."
    >
      <ChoiceField name="kind" label="What should happen" hint={kinds[kind][1]} value={kind} onChange={(value) => setKind(value as keyof typeof kinds)} options={offered.map((key) => [key, kinds[key][0]] as const)} />
      {kind === "suspension" ? <TextField name="days" label="For how many days" type="number" min={1} max={365} inputMode="numeric" defaultValue="14" /> : null}
      <ChoiceField name="category" label="What for" options={Object.entries(categories)} defaultValue={category} empty={category ? undefined : "Choose one"} />
      <TextField long limit={1000} name="message" label={`What ${name} will read`} hint={`They use Escarla in ${language}. Say what happened and which rule it broke, without naming who reported it.`} />
      <ReasonField label="Your reasons" hint="For colleagues and the audit log. The member never sees this." />
    </StaffDialog>
  );
}

export function ReinstateDialog({ member, name, category }: { member: string; name: string; category: ReportCategory }) {
  return (
    <StaffDialog
      label="Lift the decision"
      title={`Give ${name} the account back`}
      description="Every limit on the account ends now, and the member is told."
      action={enforce}
      values={{ member, kind: "reinstatement", category }}
      confirm="Lift it"
      done="The account is open again."
    >
      <ReasonField />
    </StaffDialog>
  );
}
