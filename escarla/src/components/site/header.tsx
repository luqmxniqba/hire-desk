"use client";

import { Menu as MenuIcon, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { ButtonLink } from "@/components/ui/button";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/cn";

const links = [
  { key: "experience", href: "/#experience" },
  { key: "membership", href: "/membership" },
  { key: "safety", href: "/safety" },
  { key: "help", href: "/help" },
] as const;

export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  const t = useTranslations("site.nav");
  const pathname = usePathname();
  const onHome = pathname === "/";
  const dialog = useRef<HTMLDialogElement>(null);

  // Following a link inside the menu changes the page underneath it.
  useEffect(() => dialog.current?.close(), [pathname]);

  return (
    <header
      data-tone={onHome ? "ink" : "paper"}
      className={cn("sticky top-0 z-40 border-b", onHome ? "site-header-over-image" : "border-line bg-canvas")}
    >
      <div className="page-width page-gutter flex h-18 items-center justify-between gap-8 lg:h-20">
        <Link href="/" className="-my-3 py-3" aria-label="Escarla">
          <Wordmark className="h-[1.3rem] lg:h-[1.45rem]" />
        </Link>
        <nav aria-label={t("label")} className="hidden lg:block">
          <ul className="flex gap-9 text-[0.9375rem]">
            {links.map(({ key, href }) => (
              <li key={key}>
                <Link
                  href={href}
                  aria-current={pathname === href ? "page" : undefined}
                  className="py-3 decoration-ornament decoration-1 underline-offset-[0.5em] hover:underline aria-[current=page]:underline"
                >
                  {t(key)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center gap-2 sm:gap-6">
          {signedIn ? (
            <ButtonLink href="/home" size="sm">
              {t("account")}
            </ButtonLink>
          ) : (
            <>
              <Link href="/sign-in" className="hidden py-3 text-[0.9375rem] underline-offset-[0.5em] hover:underline sm:block">
                {t("signIn")}
              </Link>
              <ButtonLink href="/join" size="sm">
                {t("join")}
              </ButtonLink>
            </>
          )}
          <button
            type="button"
            className="-me-3 grid size-11 place-items-center lg:hidden"
            aria-label={t("openMenu")}
            aria-haspopup="dialog"
            onClick={() => dialog.current?.showModal()}
          >
            <MenuIcon className="size-6" strokeWidth={1.25} />
          </button>
        </div>
      </div>

      <dialog
        ref={dialog}
        data-tone="ink"
        aria-label={t("label")}
        className="site-menu m-0 h-dvh max-h-none w-full max-w-none bg-obsidian text-ivory lg:hidden"
      >
        <div className="page-gutter flex h-18 items-center justify-between">
          <Wordmark className="h-[1.3rem]" />
          <button
            type="button"
            className="-me-3 grid size-11 place-items-center"
            aria-label={t("closeMenu")}
            onClick={() => dialog.current?.close()}
          >
            <X className="size-6" strokeWidth={1.25} />
          </button>
        </div>
        <div className="page-gutter flex h-[calc(100dvh-4.5rem)] flex-col justify-between overflow-y-auto pb-[max(2rem,env(safe-area-inset-bottom))] pt-10">
          <nav aria-label={t("label")}>
            <ul className="grid">
              {links.map(({ key, href }) => (
                <li key={key} className="border-b border-line">
                  <Link href={href} onClick={() => dialog.current?.close()} className="block py-5 font-display text-[2.25rem] leading-none font-light">
                    {t(key)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="mt-10 grid gap-3">
            {signedIn ? (
              <ButtonLink href="/home" size="lg" width="full">
                {t("account")}
              </ButtonLink>
            ) : (
              <>
                <ButtonLink href="/join" size="lg" width="full">
                  {t("join")}
                </ButtonLink>
                <ButtonLink href="/sign-in" variant="outline" size="lg" width="full">
                  {t("signIn")}
                </ButtonLink>
              </>
            )}
          </div>
        </div>
      </dialog>
    </header>
  );
}
