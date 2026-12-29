/**
 * Applies supabase/migrations to DATABASE_URL, recording each in the table the Supabase CLI uses,
 * so `supabase db push` and this script can be used interchangeably.
 *
 *   npm run db:migrate              apply what is missing
 *   npm run db:migrate -- --plan    list what would be applied
 */
import { Client } from "pg";
import { readMigrations } from "../src/server/db/migrations";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL to the database to migrate. The demonstration needs no migration step.");
  const planOnly = process.argv.includes("--plan");
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(
      `create schema if not exists supabase_migrations;
       create table if not exists supabase_migrations.schema_migrations (
         version text primary key, statements text[], name text
       );`,
    );
    const { rows } = await client.query<{ version: string }>("select version from supabase_migrations.schema_migrations");
    const applied = new Set(rows.map((row) => row.version));
    const pending = (await readMigrations()).filter((migration) => !applied.has(migration.version));
    if (pending.length === 0) console.warn("Nothing to apply.");
    for (const migration of pending) {
      console.warn(`${planOnly ? "Would apply" : "Applying"} ${migration.version} ${migration.name}`);
      if (planOnly) continue;
      await client.query("begin");
      try {
        await client.query(migration.sql);
        await client.query(
          "insert into supabase_migrations.schema_migrations (version, name, statements) values ($1, $2, $3)",
          [migration.version, migration.name, [migration.sql]],
        );
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
  } finally {
    await client.end();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
