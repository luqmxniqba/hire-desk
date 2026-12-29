"use client";

import {
  Bell,
  CircleUserRound,
  Compass,
  CreditCard,
  House,
  LifeBuoy,
  LogOut,
  MapPin,
  MessageCircle,
  Settings,
  ShieldCheck,
  UserRound,
  UsersRound,
  Wrench,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentType } from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { Avatar, type PhotoView } from "@/components/ui/member-photo";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { useAction } from "@/components/ui/use-action";
import { signOut } from "@/features/auth/actions";
import { Link, useLinkStatus, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { useBottomBar, useChrome } from "./chrome";

type Section = "home" | "discover" | "connections" | "messages";
const sections: {
  key: Section;
  href: string;
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
}[] = [
  { key: "home", href: "/home", icon: House },
  { key: "discover", href: "/discover", icon: Compass },
  { key: "connections", href: "/connections", icon: UsersRound },
  { key: "messages", href: "/messages", icon: MessageCircle },
];

/** Pages that belong under a section even though their address does not start with it. */
const belongs = (pathname: string, href: string) =>
  pathname === href ||
  pathname.startsWith(`${href}/`) ||
  (href === "/discover" && pathname.startsWith("/members/"));

export type Counts = { messages: number; notifications: number };

function Count({ value, className }: { value: number; className?: string }) {
  const t = useTranslations("app.nav");
  if (value <= 0) return null;
  return (
    <span
      className={cn(
        "grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full bg-burgundy px-1 text-[0.6875rem] leading-none font-medium text-ivory figures-tabular",
        className,
      )}
    >
      <span aria-hidden>{value > 99 ? "99+" : value}</span>
      <span className="sr-only">{t("unread", { count: value })}</span>
    </span>
  );
}

/** Answers a tap at once: where the next page is slow to arrive, its marker appears faintly first. */
function Coming({ className }: { className: string }) {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden className={cn("pointer-events-none absolute animate-fade-in bg-accent/50 [animation-delay:120ms]", className)} /> : null;
}

export function TopBar({
  name,
  photo,
  counts,
  places,
  staff,
}: {
  name: string;
  photo: PhotoView | null;
  counts: Counts;
  places: boolean;
  staff: boolean;
}) {
  const t = useTranslations("app.nav");
  const pathname = usePathname();
  const chrome = useChrome();
  if (chrome === "none") return null;
  return (
    <header
      className={cn(
        "sticky top-0 z-30 border-b border-line bg-canvas pt-[env(safe-area-inset-top)]",
        // One level down, a phone shows the page's own header with a way back instead.
        chrome === "detail" && "hidden lg:block",
      )}
    >
      <div className="page-width flex h-15 items-center gap-10 page-gutter lg:h-20">
        <Link href="/home" className="-my-2 py-2" aria-label={t("home")}>
          <Wordmark small className="h-[0.95rem] w-auto lg:h-[1.05rem]" title="Escarla" />
        </Link>
        <nav aria-label={t("label")} className="hidden grow lg:block">
          <ul className="flex justify-center gap-1">
            {sections.map(({ key, href }) => {
              const active = belongs(pathname, href);
              return (
                <li key={key}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex min-h-11 items-center gap-2 px-4 text-[0.9375rem] transition-colors",
                      "after:absolute after:inset-x-4 after:bottom-1 after:h-px after:origin-left after:bg-accent after:transition-transform after:duration-300 after:ease-settle",
                      active
                        ? "text-ink after:scale-x-100"
                        : "text-muted after:scale-x-0 hover:text-ink",
                    )}
                  >
                    {t(key)}
                    {key === "messages" ? <Count value={counts.messages} /> : null}
                    <Coming className="inset-x-4 bottom-1 h-px" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="ms-auto flex items-center gap-1 lg:ms-0 lg:gap-3">
          <Link
            href="/notifications"
            aria-current={pathname === "/notifications" ? "page" : undefined}
            className="relative grid size-11 place-items-center rounded-full hover:bg-ink/[0.05]"
          >
            <Bell aria-hidden className="size-[1.3rem]" strokeWidth={1.5} />
            <span className="sr-only">{t("notifications")}</span>
            <Count value={counts.notifications} className="absolute end-0.5 top-0.5" />
          </Link>
          <AccountMenu {...{ name, photo, places, staff }} />
        </div>
      </div>
    </header>
  );
}

function AccountMenu({
  name,
  photo,
  places,
  staff,
}: {
  name: string;
  photo: PhotoView | null;
  places: boolean;
  staff: boolean;
}) {
  const t = useTranslations("app.nav");
  const c = useTranslations("common.actions");
  const { run, pending } = useAction(signOut, { toast: true });
  const entry = (href: string, label: string, Icon: typeof Bell) => (
    <MenuItem asChild>
      <Link href={href}>
        <Icon aria-hidden strokeWidth={1.5} />
        {label}
      </Link>
    </MenuItem>
  );
  return (
    <Menu
      trigger={
        <button
          type="button"
          aria-label={t("you")}
          className="hidden rounded-full lg:block"
          disabled={pending}
        >
          <Avatar photo={photo} name={name} size="sm" />
        </button>
      }
    >
      <p className="px-4 pt-1.5 pb-2 font-display text-[1.25rem]">{name}</p>
      {entry("/profile", t("profile"), UserRound)}
      {entry("/settings", t("settings"), Settings)}
      {entry("/settings/membership", t("membership"), CreditCard)}
      {places ? entry("/places", t("places"), MapPin) : null}
      <MenuSeparator />
      {entry("/safety", t("safety"), ShieldCheck)}
      {entry("/support", t("support"), LifeBuoy)}
      {staff ? (
        <MenuItem asChild>
          {/* Administration has a root layout of its own, outside the localised routes. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/admin">
            <Wrench aria-hidden strokeWidth={1.5} />
            {t("administration")}
          </a>
        </MenuItem>
      ) : null}
      <MenuSeparator />
      <MenuItem onSelect={() => run({})}>
        <LogOut aria-hidden strokeWidth={1.5} />
        {c("signOut")}
      </MenuItem>
    </Menu>
  );
}

/** Five destinations within reach of a thumb. */
export function BottomBar({ counts }: { counts: Counts }) {
  const t = useTranslations("app.nav");
  const pathname = usePathname();
  const visible = useBottomBar();
  if (!visible) return null;
  // The spacer keeps the end of the page clear of the bar.
  const items = [...sections, { key: "you" as const, href: "/profile", icon: CircleUserRound }];
  return (
    <>
      <div aria-hidden className="h-[calc(4rem+env(safe-area-inset-bottom))] shrink-0 lg:hidden" />
      <nav
        aria-label={t("label")}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-canvas pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="mx-auto grid h-16 max-w-xl grid-cols-5">
          {items.map(({ key, href, icon: Icon }) => {
            const active =
              key === "you"
                ? /^\/(profile|settings|support|places)/.test(pathname)
                : belongs(pathname, href);
            return (
              <li key={key}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex h-full flex-col items-center justify-center gap-1 text-[0.6875rem] leading-none transition-colors",
                    "before:absolute before:inset-x-5 before:-top-px before:h-0.5 before:origin-center before:bg-accent before:transition-transform before:duration-300 before:ease-settle",
                    active ? "text-ink before:scale-x-100" : "text-muted before:scale-x-0",
                  )}
                >
                  <span className="relative">
                    <Icon
                      aria-hidden
                      className="size-[1.45rem]"
                      strokeWidth={active ? 1.75 : 1.4}
                    />
                    {key === "messages" ? (
                      <Count value={counts.messages} className="absolute -end-2.5 -top-1.5" />
                    ) : null}
                  </span>
                  {t(key)}
                  <Coming className="inset-x-5 -top-px h-0.5" />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
