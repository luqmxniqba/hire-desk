"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/ui/use-action";
import { cn } from "@/lib/cn";
import { leaveDemonstration, openAs, simulateOutcome } from "./actions";

export function OpenAs({ who, children, className }: { who: string; children: ReactNode; className?: string }) {
  const { run, pending } = useAction(openAs, { toast: true });
  return (
    <button
      type="button"
      disabled={pending}
      aria-busy={pending || undefined}
      onClick={() => run({ key: who })}
      className={cn("group w-full text-start disabled:opacity-60 aria-busy:cursor-progress", className)}
    >
      {children}
    </button>
  );
}

export function LeaveDemonstration() {
  const { run, pending } = useAction(leaveDemonstration, { toast: true });
  return (
    <Button variant="outline" size="sm" pending={pending} onClick={() => run({})}>
      Sign out
    </Button>
  );
}

export function OutcomeButton({ id, outcome, title, detail }: { id: string; outcome: string; title: string; detail: string }) {
  const { run, pending } = useAction(simulateOutcome, { toast: true });
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => run({ id, outcome })}
      className="group flex w-full items-baseline justify-between gap-6 border-b border-line py-5 text-start disabled:opacity-60"
    >
      <span>
        <span className="block font-medium underline decoration-transparent underline-offset-4 transition-colors group-hover:decoration-ornament">
          {title}
        </span>
        <span className="type-small mt-0.5 block text-muted">{detail}</span>
      </span>
      <span aria-hidden className="text-muted transition-transform duration-200 group-hover:translate-x-1">
        →
      </span>
    </button>
  );
}
