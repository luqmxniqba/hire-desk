import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { env } from "@/server/env";
import { supabaseCookieName, withinSession } from "./cookie-names";
import { visitorHeaders } from "./visitor";

function settings() {
  const { supabase } = env();
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

const alone = { persistSession: false, autoRefreshToken: false };

/**
 * Acts as whoever the visitor's cookies say they are. The tokens are HttpOnly: page scripts can
 * never read them. The secret key only vouches for the address passed along with each request; what
 * a request may do still depends on the visitor's own token.
 */
export async function supabaseForRequest() {
  const { url, secretKey } = settings();
  const jar = await cookies();
  return createServerClient(url, secretKey, {
    global: { headers: visitorHeaders(await headers()) },
    cookieOptions: {
      name: supabaseCookieName,
      httpOnly: true,
      sameSite: "lax",
      secure: env().siteUrl.startsWith("https://"),
      path: "/",
    },
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) {
        try {
          for (const { name, value, options } of values) jar.set(name, value, withinSession(options));
        } catch {
          // Server Components cannot write cookies. src/proxy.ts refreshes tokens before rendering.
        }
      },
    },
  });
}

/** Full access. Only for storage, and for what the sign-in service lets nobody but its owner do. */
export function supabaseAdmin() {
  const { url, secretKey } = settings();
  return createClient(url, secretKey, { auth: alone });
}

/** Checks a password without touching the visitor's own session. */
export async function supabaseThrowaway() {
  const { url, secretKey } = settings();
  return createClient(url, secretKey, { auth: alone, global: { headers: visitorHeaders(await headers()) } });
}
