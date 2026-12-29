import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { env } from "@/server/env";
import { supabaseCookieName } from "./cookie-names";

function settings() {
  const { supabase } = env();
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

/** Tied to the visitor's cookies. The tokens are HttpOnly: page scripts can never read them. */
export async function supabaseForRequest() {
  const { url, publishableKey } = settings();
  const jar = await cookies();
  return createServerClient(url, publishableKey, {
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
          for (const { name, value, options } of values) jar.set(name, value, options);
        } catch {
          // Server Components cannot write cookies. src/proxy.ts refreshes tokens before rendering.
        }
      },
    },
  });
}

/** Full access. Only for storage and for removing a second factor after a recovery code. */
export function supabaseAdmin() {
  const { url, secretKey } = settings();
  return createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Checks a password without touching the visitor's own session. */
export function supabaseThrowaway() {
  const { url, publishableKey } = settings();
  return createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
