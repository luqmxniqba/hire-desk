import "server-only";
import { cookies } from "next/headers";
import { sign, verifySigned } from "@/server/crypto";
import { env } from "@/server/env";
import { sessionCookie, sessionDays } from "./cookie-names";

/**
 * Says which session this browser opened, signed by us and out of reach of page scripts.
 *
 * In live use Supabase's own token says who somebody is, and a page holds a copy of it for live
 * updates. This cookie is what makes the copy useless anywhere else: a session counts only in the
 * browser that signed in.
 */
export type OpenedSession = { sessionId: string; userId: string };

export const cookieOptions = () => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: env().siteUrl.startsWith("https://"),
  path: "/",
});

export async function rememberSession({ sessionId, userId }: OpenedSession): Promise<void> {
  (await cookies()).set(sessionCookie, sign(`${sessionId}~${userId}`, "session"), {
    ...cookieOptions(),
    maxAge: sessionDays * 86_400,
  });
}

export async function rememberedSession(): Promise<OpenedSession | null> {
  const payload = verifySigned((await cookies()).get(sessionCookie)?.value, "session");
  const [sessionId, userId] = payload?.split("~") ?? [];
  return sessionId && userId ? { sessionId, userId } : null;
}

export async function forgetSession(): Promise<void> {
  (await cookies()).delete(sessionCookie);
}
