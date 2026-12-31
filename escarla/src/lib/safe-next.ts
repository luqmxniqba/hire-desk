import { withoutLocale } from "@/i18n/paths";

/** Where to go after signing in. Only paths on this site, so a crafted link cannot send anyone elsewhere. */
export function safeNext(value: unknown, fallback = "/home"): string {
  if (typeof value !== "string" || !value.startsWith("/") || /^\/[/\\]/.test(value) || /[\u0000-\u001f\\]/.test(value)) {
    return fallback;
  }
  const url = new URL(value, "https://escarla.invalid");
  if (url.origin !== "https://escarla.invalid" || /^\/(sign-in|join|forgot|api)(\/|$)/.test(withoutLocale(url.pathname))) return fallback;
  return url.pathname + url.search;
}
