"use client";

import { Button } from "@/components/ui/button";

export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="max-w-xl py-16">
      <h1 className="type-title">This page couldn’t be opened</h1>
      <p className="mt-4 text-muted">
        Nothing you did has been lost, and the fault has been recorded{error.digest ? <> as <span className="figures-tabular text-ink">{error.digest}</span></> : null}. If it happens again, look at System or tell whoever looks after the server.
      </p>
      <Button className="mt-8" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
