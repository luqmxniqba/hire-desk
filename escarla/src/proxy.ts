import { createServerClient } from "@supabase/ssr";
import createIntlMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
import { defaultLocale } from "@/i18n/config";
import { localeIn, withLocale, withoutLocale } from "@/i18n/paths";
import { routing } from "@/i18n/routing";
import { memberAreas } from "@/lib/areas";
import { sessionCookie, supabaseCookieName, withinSession } from "@/server/auth/cookie-names";
import { visitorHeaders } from "@/server/auth/visitor";

/**
 * Runs before every page: picks the language, refreshes sign-in tokens, turns away signed-out
 * visitors early, and sets a Content-Security-Policy with a fresh nonce.
 *
 * The sign-in check here is a courtesy, not a control. It only looks for a cookie. Pages, actions
 * and route handlers each verify the session for themselves, and the database checks again.
 */

const handleLocale = createIntlMiddleware(routing);

/** Areas that live outside the locale segment. */
const unlocalised = /^\/(admin|demo|api)(\/|$)/;
const memberArea = new RegExp(`^/(${memberAreas.join("|")})(/|$)`);

// The same choice src/server/env.ts makes, which this file cannot import.
const supabaseUrl = process.env.ESCARLA_MODE === "demo" ? undefined : process.env.SUPABASE_URL?.replace(/\/$/, "");
const supabaseKey = process.env.SUPABASE_SECRET_KEY;
const live = Boolean(supabaseUrl && supabaseKey);

function contentSecurityPolicy(nonce: string, secure: boolean): string {
  const development = process.env.NODE_ENV === "development";
  const connect = ["'self'"];
  if (supabaseUrl) connect.push(supabaseUrl, supabaseUrl.replace(/^http/, "ws"));
  if (development) connect.push("ws:");
  const policy: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(development ? ["'unsafe-eval'"] : [])],
    // The development overlay writes its own style tags; production allows only ours.
    "style-src": development ? ["'self'", "'unsafe-inline'"] : ["'self'", `'nonce-${nonce}'`],
    // React and Motion set the style attribute directly. Attributes cannot run script.
    "style-src-attr": ["'unsafe-inline'"],
    "img-src": ["'self'", "blob:", "data:"],
    "font-src": ["'self'"],
    "connect-src": connect,
    "worker-src": ["'self'"],
    "manifest-src": ["'self'"],
    "frame-src": ["'none'"],
    "object-src": ["'none'"],
    "base-uri": ["'none'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  const text = Object.entries(policy).map(([name, values]) => `${name} ${values.join(" ")}`);
  if (secure) text.push("upgrade-insecure-requests");
  return text.join("; ");
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const nonce = btoa(crypto.randomUUID());
  const secure = (request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol).startsWith("https");
  const policy = contentSecurityPolicy(nonce, secure);

  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", policy);
  headers.set("x-escarla-path", pathname + search);

  // Refresh Supabase tokens before rendering, because Server Components cannot write cookies.
  const refreshed: Array<{ name: string; value: string; options: object }> = [];
  if (live && request.cookies.getAll().some((cookie) => cookie.name.startsWith(supabaseCookieName))) {
    const jar = new Map(request.cookies.getAll().map(({ name, value }) => [name, value]));
    const supabase = createServerClient(supabaseUrl!, supabaseKey!, {
      global: { headers: visitorHeaders(request.headers) },
      cookieOptions: {
        name: supabaseCookieName,
        httpOnly: true,
        sameSite: "lax",
        secure,
        path: "/",
      },
      cookies: {
        getAll: () => [...jar].map(([name, value]) => ({ name, value })),
        setAll(values) {
          for (const { name, value, options } of values) {
            if (value) jar.set(name, value);
            else jar.delete(name);
            refreshed.push({ name, value, options: withinSession(options) });
          }
        },
      },
    });
    await supabase.auth.getClaims();
    if (refreshed.length > 0) {
      headers.set("cookie", [...jar].map(([name, value]) => `${name}=${value}`).join("; "));
    }
  }

  const hasSession =
    request.cookies.has(sessionCookie) && (!live || /(^|;\s*)escarla-auth[^=]*=./.test(headers.get("cookie") ?? ""));

  let response: NextResponse;
  if (!hasSession && (memberArea.test(withoutLocale(pathname)) || /^\/admin(\/|$)/.test(pathname))) {
    const target = request.nextUrl.clone();
    target.pathname = withLocale("/sign-in", localeIn(pathname) ?? defaultLocale);
    target.search = `?next=${encodeURIComponent(pathname + search)}`;
    response = NextResponse.redirect(target);
  } else if (unlocalised.test(pathname)) {
    response = NextResponse.next({ request: { headers } });
  } else {
    // Only the URL and headers matter for routing; the original request keeps its body.
    response = handleLocale(new NextRequest(request.url, { headers, method: request.method }));
  }

  for (const { name, value, options } of refreshed) response.cookies.set(name, value, options);
  response.headers.set("content-security-policy", policy);
  return response;
}

export const config = {
  // Everything except build output, optimised images and files with an extension.
  matcher: ["/((?!_next/static|_next/image|.*\\.[a-z0-9]{2,12}$).*)"],
};
