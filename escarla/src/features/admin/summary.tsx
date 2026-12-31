"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/ui/use-action";
import { summarise } from "./actions";

/** A reading aid. It says where it came from, and it never suggests what to decide. */
export function Summary({ caseId, text, mayAsk, connected }: { caseId: string; text: string | null; mayAsk: boolean; connected: boolean }) {
  const [written, setWritten] = useState(text);
  const router = useRouter();
  const { run, pending } = useAction(summarise, {
    toast: true,
    onSuccess: (data) => {
      setWritten(data.text);
      router.refresh();
    },
  });
  return (
    <div>
      {written ? <p className="max-w-prose whitespace-pre-line">{written}</p> : <p className="text-muted">A short account of what’s on record, to read before the details.</p>}
      {written ? (
        <p className="type-caption mt-2 text-muted">
          {connected ? "Written by an AI model from the reports. It can be wrong, and it isn’t a finding." : "Put together by rules from what’s on record. It isn’t a finding."}
        </p>
      ) : null}
      {mayAsk ? (
        <Button variant="outline" size="sm" pending={pending} className="mt-4" onClick={() => run({ case: caseId })}>
          {written ? "Write it again" : "Summarise the case"}
        </Button>
      ) : null}
    </div>
  );
}
