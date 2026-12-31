import "server-only";
import { sql } from "@/server/db";

/**
 * By when something in a case has to come down by law, while it is still up. For a query that calls
 * cases `c`.
 */
export const removalDue = sql<Date | null>`app.removal_due(c)`;
