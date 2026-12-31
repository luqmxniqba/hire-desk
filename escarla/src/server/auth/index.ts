import "server-only";
import { cache } from "react";
import { env } from "@/server/env";
import type { AuthProvider, Session } from "./types";

export type { AuthProvider, Session } from "./types";

export async function auth(): Promise<AuthProvider> {
  return env().supabase ? (await import("./supabase")).supabaseAuth : (await import("./local")).localAuth;
}

/** The current session, looked up once per request. Says nothing about account status. */
export const currentSession = cache(async (): Promise<Session | null> => (await auth()).session());
