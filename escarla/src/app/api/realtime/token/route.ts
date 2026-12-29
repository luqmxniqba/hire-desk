import { supabaseForRequest } from "@/server/auth/supabase-client";
import { env } from "@/server/env";
import { getViewer } from "@/server/viewer";

export const dynamic = "force-dynamic";

/**
 * A short-lived token that lets this browser join its own private channels, and nothing else: the
 * session cookie itself stays out of reach of scripts. Held in memory by the page, never stored.
 */
export async function GET(): Promise<Response> {
  const headers = { "cache-control": "private, no-store" };
  if (!env().supabase) return new Response(null, { status: 404, headers });
  if (!(await getViewer())) return new Response(null, { status: 401, headers });
  const supabase = await supabaseForRequest();
  // getViewer() has just had the service verify this session, so reading it here is safe.
  const { data } = await supabase.auth.getSession();
  if (!data.session) return new Response(null, { status: 401, headers });
  return Response.json({ token: data.session.access_token }, { headers });
}
