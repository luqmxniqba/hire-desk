"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/ui/use-action";
import { findByEmail } from "./actions";

/**
 * A name searches the list. An address goes to the server privately, never into the page's own
 * address, where it would end up in browser history and logs.
 */
export function FindMember({ initial }: { initial: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const { run, pending, error } = useAction(findByEmail, {
    onSuccess: ({ id }) => {
      if (id) router.push(`/admin/members/${id}`);
      else setMessage("No account uses that address.");
    },
  });
  return (
    <form
      role="search"
      className="w-full max-w-md"
      onSubmit={(event) => {
        event.preventDefault();
        const text = String(new FormData(event.currentTarget).get("q") ?? "").trim();
        setMessage("");
        if (text.includes("@")) run({ email: text });
        else router.push(text ? `/admin/members?q=${encodeURIComponent(text)}` : "/admin/members");
      }}
    >
      <label htmlFor="find-member" className="sr-only">
        Name or email address
      </label>
      <div className="flex items-end gap-3">
        <input
          id="find-member"
          name="q"
          type="search"
          defaultValue={initial}
          placeholder="Name, or a whole email address"
          autoComplete="off"
          className="h-11 min-w-0 flex-1 border-0 border-b border-line-strong bg-transparent outline-none placeholder:text-muted/80 focus:border-ink"
        />
        <Button type="submit" variant="outline" size="sm" pending={pending}>
          <Search aria-hidden strokeWidth={1.5} /> Find
        </Button>
      </div>
      <p role="status" className="type-small mt-2 min-h-5 text-muted">
        {error ?? message}
      </p>
    </form>
  );
}
