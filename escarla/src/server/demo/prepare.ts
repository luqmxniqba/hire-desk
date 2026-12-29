import "server-only";
import { sql } from "kysely";
import type { Db } from "@/server/db";
import { ConfigurationError } from "@/server/env";
import { seedConnections } from "./seed-connections";
import { seedMembers } from "./seed-members";
import { seedOperations } from "./seed-operations";

/**
 * Fills an empty database with fictional people. Refuses outright if it finds a real account,
 * and the database itself refuses to hold a fictional one unless it has been marked as a
 * demonstration, so the two can never mix.
 */
export async function prepareDemonstration(root: Db): Promise<void> {
  const [found] = (
    await sql<{ ready: boolean }>`select to_regclass('app.accounts') is not null as ready`.execute(root)
  ).rows;
  if (!found?.ready) {
    throw new ConfigurationError("This database has no Escarla tables yet. Run: npm run db:migrate");
  }
  await root.transaction().execute(async (plain) => {
    const tx = plain.withSchema("app");
    await sql`select pg_advisory_xact_lock(hashtext('escarla-demonstration'))`.execute(tx);
    const accounts = await tx
      .selectFrom("accounts")
      .select((eb) => [
        eb.fn.countAll<number>().as("all"),
        eb.fn.countAll<number>().filterWhere("is_demo", "=", false).as("real"),
      ])
      .executeTakeFirstOrThrow();
    if (Number(accounts.real) > 0) {
      throw new ConfigurationError("This database holds real accounts, so it cannot be used for a demonstration.");
    }
    if (Number(accounts.all) > 0) return;
    const set = (key: string, value: unknown) =>
      tx.updateTable("settings").set({ value: JSON.stringify(value) }).where("key", "=", key).execute();
    await set("demonstration_mode", true);
    await set("photo_review", "automatic");
    await seedMembers(tx);
    await seedConnections(tx);
    await seedOperations(tx);
    // The sample accounts follow the same rules as anybody's.
    await sql`select app.settle_account(id) from app.accounts`.execute(tx);
  });
}
