import "server-only";
import { cache } from "react";
import { asSystem, call, sql } from "@/server/db";
import { demoPassword } from "@/server/demo/password";
import { isDemo } from "@/server/env";
import type { Viewer } from "@/server/viewer";

export const graceDays = cache(() => asSystem((tx) => call<number>(tx, sql`(app.setting('deletion_grace_days'))::integer`)));

/** Shown beside password questions, so a visitor playing a fictional person can answer them. */
export const demonstrationPassword = (viewer: Viewer): string | null => (isDemo() && viewer.isDemo ? demoPassword : null);
