import { supabaseForRequest } from "@/server/auth/supabase-client";
import { env } from "@/server/env";
import { getViewer } from "@/server/viewer";

export const dynamic = "force-dynamic";

/**
 * The visitor's access token, so that this browser can join its own private channels. It works for
 * an hour at most and is held in memory by the page, never stored.
 *
 * Should it ever be stolen, it opens nothing else. This site wants a cookie of its own beside it,
 * which scripts cannot read (src/server/auth/session-cookie.ts). At Supabase the "app" schema is not
 * exposed, a new password takes the old one, and a new address takes both mailboxes.
 */
export async function GET(): Promise<Response> {
  const headers = { "cache-control": "private, no-store" };
  if (!env().supabase) return new Response(null, { status: 404, headers });
  if (!(await getViewer())) return new Response(null, { status: 401, headers });
  const supabase = await supabaseForRequest();
  // getViewer() has just had the service verify this session, so reading it here is safe.
  const { data } = await supabase.auth.getSession();
  if (!data.session) return new Response(null, { status: 401, headers });
  const { access_token: token, expires_at: ends = 0 } = data.session;
  return Response.json({ token, until: (ends - 60) * 1000 }, { headers });
}
