"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useAction } from "@/components/ui/use-action";
import { previewRetention, runJobNow, verifyAudit } from "./actions";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/toast";

/** Recalculates every link in the chain, so an entry changed or removed behind our backs shows up. */
export function CheckAudit() {
  const [result, setResult] = useState<{ checked: number; broken: number | null } | null>(null);
  const { run, pending } = useAction(verifyAudit, { toast: true, onSuccess: setResult });
  return (
    <div>
      <Button variant="outline" size="sm" pending={pending} onClick={() => run()}>
        Check the log is intact
      </Button>
      {result ? (
        <Notice role="status" tone={result.broken ? "danger" : "positive"} className="mt-5" title={result.broken ? `Entry ${result.broken} doesn’t match` : "The log is intact"}>
          {result.broken ? (
            <>
              It, or something before it, was changed outside the application. Tell the owner now, and don’t change anything else.{" "}
              <Link href={`/admin/audit?before=${result.broken + 1}`} className="underline underline-offset-4">See where</Link>
            </>
          ) : (
            `${result.checked === 1 ? "One entry was" : `${result.checked} entries were`} checked, and each one matches the one before it.`
          )}
        </Notice>
      ) : null}
    </div>
  );
}

export function PreviewRetention({ names }: { names: Record<string, string> }) {
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const { run, pending } = useAction(previewRetention, { toast: true, onSuccess: setCounts });
  const due = counts ? Object.entries(counts).filter(([, count]) => count > 0) : [];
  return (
    <div>
      <Button variant="outline" size="sm" pending={pending} onClick={() => run()}>
        See what the next run would delete
      </Button>
      {counts ? (
        <div role="status" className="mt-5">
          {due.length === 0 ? (
            <p className="text-muted">Nothing has been kept too long.</p>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {due.map(([key, count]) => (
                <li key={key} className="flex justify-between gap-6 py-2.5">
                  <span>{names[key] ?? key}</span>
                  <span className="figures-tabular">{count}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="type-small mt-3 text-muted">Counted only. Nothing has been deleted.</p>
        </div>
      ) : null}
    </div>
  );
}

export function RunJob({ job }: { job: string }) {
  const router = useRouter();
  const toast = useToast();
  const { run, pending } = useAction(runJobNow, {
    toast: true,
    onSuccess: (result) => {
      toast(result.detail, result.ok ? undefined : { tone: "danger" });
      router.refresh();
    },
  });
  return (
    <Button variant="quiet" size="sm" className="h-8" pending={pending} onClick={() => run({ job })}>
      Run now
    </Button>
  );
}
