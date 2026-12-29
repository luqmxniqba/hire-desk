/** Shared with src/proxy.ts, which must stay free of server-only imports. */

/** Which session this browser opened, signed by us. See session-cookie.ts. */
export const sessionCookie = "escarla_session";
/** Supabase's tokens, in live use only. */
export const supabaseCookieName = "escarla-auth";
/** Fifteen minutes long. Ties an emailed code to the browser that asked for it. */
export const pendingCookie = "escarla_pending";

/** How long somebody stays signed in, as the cookie policy says. The database holds sessions to the same limit. */
export const sessionDays = 30;

/** The library would keep its cookies for 400 days. */
export const withinSession = <T extends { maxAge?: number }>(options: T): T =>
  options.maxAge ? { ...options, maxAge: Math.min(options.maxAge, sessionDays * 86_400) } : options;
