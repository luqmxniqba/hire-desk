import { cp, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Client } from "pg";
import { afterAll, inject } from "vitest";
import { readLocalBootstrap, readMigrations } from "@/server/db/migrations";

/**
 * Runs before each test file, ahead of its imports.
 *
 * By default the file gets its own copy of the prepared embedded database. Set TEST_DATABASE_URL to
 * run the same tests against a local PostgreSQL or Supabase instead: it is emptied and filled again
 * for every file, so only a database on this machine that holds no real account is accepted.
 */
const own = await mkdtemp(path.join(os.tmpdir(), "escarla-test-"));
const url = process.env.TEST_DATABASE_URL;

Object.assign(process.env, {
  ESCARLA_MODE: "demo",
  ESCARLA_DATA_DIR: own,
  DATABASE_URL: url ?? "",
  SITE_URL: "http://localhost:3000",
});

if (url) {
  if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)) {
    throw new Error("TEST_DATABASE_URL must point at a database on this machine: the tests empty it.");
  }
  const client = new Client({ connectionString: url });
  await client.connect();
  const { rows } = await client.query<{ ready: boolean }>("select to_regclass('app.accounts') is not null as ready");
  if (rows[0]?.ready) {
    const real = await client.query("select 1 from app.accounts where not is_demo limit 1");
    if (real.rowCount) throw new Error("That database holds real accounts. The tests will not touch it.");
    await client.query("delete from auth.users where id in (select id from app.accounts) or email like '%@example.test'");
    await client.query("drop schema app cascade");
  }
  // What Supabase brings along, for a server that isn't Supabase's. `npm run db:migrate` does the same.
  const { rows: places } = await client.query<{ supabase: boolean }>("select to_regclass('auth.users') is not null as supabase");
  if (!places[0]?.supabase) await client.query(await readLocalBootstrap());
  for (const migration of await readMigrations()) await client.query(migration.sql);
  await client.end();
} else {
  await cp(inject("prepared"), own, { recursive: true });
}

afterAll(async () => {
  const { database } = await import("@/server/db");
  await (await database()).destroy();
  await rm(own, { recursive: true, force: true });
});
