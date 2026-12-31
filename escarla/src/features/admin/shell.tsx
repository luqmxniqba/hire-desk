"use client";

import { LogOut, Menu as MenuIcon, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog } from "radix-ui";
import { useState, type ReactNode } from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { cn } from "@/lib/cn";
import type { Area } from "./areas";

/** One column of plain words at the side, or behind a button on a phone. */
function Areas({ areas, onChoose }: { areas: Area[]; onChoose?: () => void }) {
  const path = usePathname();
  const current = (href: string) => (href === "/admin" ? path === href : path === href || path.startsWith(`${href}/`));
  return (
    <nav aria-label="Administration" className="grid gap-5 lg:gap-4">
      {areas.map((area) => (
        <div key={area.title ?? "first"}>
          {area.title ? <p className="type-caption mb-1 text-muted">{area.title}</p> : null}
          <ul>
            {area.items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onChoose}
                  aria-current={current(item.href) ? "page" : undefined}
                  className={cn(
                    "-ms-4 flex min-h-[1.875rem] items-center border-s-2 border-transparent ps-3.5 text-[0.9375rem] text-ink-soft transition-colors hover:text-ink max-lg:min-h-11",
                    current(item.href) && "border-accent font-medium text-ink",
                  )}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Person({ name, role, signOut }: { name: string; role: string; signOut: ReactNode }) {
  return (
    <div className="border-t border-line pt-4">
      <p className="text-[0.9375rem] font-medium">{name}</p>
      <p className="type-caption text-muted">{role}</p>
      <div className="mt-2">{signOut}</div>
    </div>
  );
}

export function Shell({ areas, name, role, signOut, children }: { areas: Area[]; name: string; role: string; signOut: () => Promise<void>; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const leave = (
    <form action={signOut}>
      <button type="submit" className="type-small -ms-0.5 inline-flex min-h-9 items-center gap-2 text-muted hover:text-ink">
        <LogOut aria-hidden className="size-4" strokeWidth={1.5} /> Sign out
      </button>
    </form>
  );
  const home = (
    <Link href="/admin" className="inline-flex h-11 items-center gap-3">
      <Wordmark small className="h-4 w-auto" title="Escarla" />
      <span className="type-small text-muted">Administration</span>
    </Link>
  );
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-line bg-canvas px-5 lg:hidden">
        {home}
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Trigger className="-me-2.5 grid size-11 place-items-center" aria-label="Open the menu">
            <MenuIcon className="size-5" strokeWidth={1.5} />
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-scrim data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
            <Dialog.Content
              aria-describedby={undefined}
              data-tone="paper"
              className="fixed inset-y-0 end-0 z-50 flex w-[min(20rem,88vw)] flex-col gap-8 overflow-y-auto bg-raised px-7 py-5 text-ink outline-none data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in"
            >
              <div className="flex items-center justify-between">
                <Dialog.Title className="type-small text-muted">Menu</Dialog.Title>
                <Dialog.Close className="-me-2.5 grid size-11 place-items-center" aria-label="Close">
                  <X className="size-5" strokeWidth={1.5} />
                </Dialog.Close>
              </div>
              <Areas areas={areas} onChoose={() => setOpen(false)} />
              <Person name={name} role={role} signOut={leave} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </header>
      <aside className="hidden border-e border-line lg:block">
        <div className="sticky top-0 flex max-h-[calc(100dvh-var(--banner))] flex-col px-8 pt-6 pb-4">
          {home}
          {/* Only the list scrolls, so signing out is always in reach. */}
          <div className="-mx-4 my-5 min-h-0 overflow-y-auto px-4">
            <Areas areas={areas} />
          </div>
          <Person name={name} role={role} signOut={leave} />
        </div>
      </aside>
      <main id="content" tabIndex={-1} className="min-w-0 outline-none">
        <div className="mx-auto max-w-[76rem] px-5 py-10 sm:px-8 lg:px-12 lg:py-12">{children}</div>
      </main>
    </div>
  );
}
