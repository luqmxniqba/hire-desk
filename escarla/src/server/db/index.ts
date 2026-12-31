import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { Kysely, PostgresDialect, sql, type RawBuilder, type Transaction } from "kysely";
import { ConfigurationError, env } from "@/server/env";
import { fromDatabase } from "@/server/errors";
import { connectionTo } from "./connection";
import { readLocalBootstrap, readMigrations } from "./migrations";
import { ExclusivePGliteDialect } from "./pglite-dialect";
import type { Database } from "./types.generated";

export type { Database } from "./types.generated";
export type Db = Kysely<Database>;
export type Tx = Transaction<Database>;

const INT8 = 20;
const DATE = 1082;
const NUMERIC = 1700;

async function openPool(url: string): Promise<Db> {
  const { Pool, types } = await import("pg");
  // Match src/server/db/types.generated.ts: dates stay calendar dates, counts are numbers.
  types.setTypeParser(DATE, (value) => value);
  types.setTypeParser(INT8, Number);
  types.setTypeParser(NUMERIC, Number);
  const pool = new Pool({
    ...connectionTo(url),
    max: env().serverless ? 3 : 10,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 8_000,
  });
  pool.on("error", (error) => console.error("[db] idle connection failed", error.message));
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
}

/**
 * The demonstration's own PostgreSQL, running inside this process. Its folder is named after the
 * schema and the sample data, so changing either starts afresh instead of half-migrating.
 */
async function openEmbedded(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { serverless, dataDir } = env();
  const [bootstrap, migrations] = await Promise.all([readLocalBootstrap(), readMigrations()]);
  const { sampleRevision } = await import("@/server/demo/revision");
  const fingerprint = createHash("sha256")
    .update([bootstrap, ...migrations.map((migration) => migration.sql), sampleRevision].join("\0"))
    .digest("hex")
    .slice(0, 12);
  const folder = `demo-db-${fingerprint}`;
  if (!serverless) {
    await mkdir(dataDir, { recursive: true });
    const stale = (await readdir(dataDir)).filter((name) => name.startsWith("demo-db-") && name !== folder);
    await Promise.all(stale.map((name) => rm(path.join(dataDir, name), { recursive: true, force: true })));
  }
  const pglite = await PGlite.create({
    dataDir: serverless ? undefined : path.join(dataDir, folder),
    parsers: { [DATE]: (value: string) => value, [INT8]: Number, [NUMERIC]: Number },
  });
  const { rows } = await pglite.query<{ ready: boolean }>("select to_regclass('app.settings') is not null as ready");
  if (!rows[0]?.ready) {
    await pglite.transaction(async (tx) => {
      await tx.exec(bootstrap);
      for (const migration of migrations) await tx.exec(migration.sql);
    });
  }
  return new Kysely<Database>({ dialect: new ExclusivePGliteDialect(async () => pglite) });
}

async function open(): Promise<Db> {
  const { mode, databaseUrl } = env();
  const db = databaseUrl ? await openPool(databaseUrl) : await openEmbedded();
  if (mode === "demo") {
    const { prepareDemonstration } = await import("@/server/demo/prepare");
    await prepareDemonstration(db);
  } else {
    await checkLive(db);
  }
  return db;
}

/** The demonstration refuses a database with real people in it. This is the same promise the other way round. */
async function checkLive(db: Db): Promise<void> {
  const ready = await sql<{ ready: boolean }>`select to_regclass('app.settings') is not null as ready`.execute(db);
  if (!ready.rows[0]?.ready) {
    throw new ConfigurationError("This database has no Escarla tables yet. Run: npm run db:migrate");
  }
  const marked = await sql`select 1 from app.settings where key = 'demonstration_mode' and value = 'true'::jsonb`.execute(db);
  if (marked.rows.length > 0) {
    throw new ConfigurationError("This database holds the demonstration's fictional people, so it cannot be used for real members.");
  }
}

// One connection pool per process, surviving hot reloads in development.
const holder = globalThis as typeof globalThis & { __escarlaDb?: Promise<Db> };

export function database(): Promise<Db> {
  holder.__escarlaDb ??= open().catch((error: unknown) => {
    holder.__escarlaDb = undefined;
    throw error;
  });
  return holder.__escarlaDb;
}

// Contexts ---------------------------------------------------------------------------------------

type Role = "authenticated" | "escarla_staff" | "service_role";
type Scope = { after: Array<() => unknown> };

const scope = new AsyncLocalStorage<Scope>();

async function inContext<T>(role: Role, userId: string | null, run: (tx: Tx) => Promise<T>): Promise<T> {
  if (scope.getStore()) {
    // A second connection from inside a transaction can deadlock a small pool, and always
    // deadlocks the embedded database. Pass the transaction down instead.
    throw new Error("A database context is already open in this call");
  }
  const db = await database();
  const current: Scope = { after: [] };
  const claims = userId ? JSON.stringify({ sub: userId, role }) : "{}";
  const limit = env().databaseUrl ? sql`, set_config('statement_timeout', '15s', true)` : sql``;
  let result: T;
  try {
    result = await scope.run(current, () =>
      db.transaction().execute(async (tx) => {
        // For this transaction only, so that it holds behind a pooler that hands connections round.
        await sql`select set_config('role', ${role}, true), set_config('request.jwt.claims', ${claims}, true)${limit}`.execute(tx);
        // Unprefixed table names mean the "app" schema; "auth.users" and the like say so themselves.
        return run(tx.withSchema("app"));
      }),
    );
  } catch (error) {
    throw fromDatabase(error);
  }
  for (const task of current.after) {
    try {
      await task();
    } catch (error) {
      console.error("[db] after-commit task failed", error);
    }
  }
  return result;
}

/** Acts as one member. Row-level security limits every query to what they may see. */
export const asMember = <T>(userId: string, run: (tx: Tx) => Promise<T>) =>
  inContext("authenticated", userId, run);

/** Acts as a member of staff. Limited by named permission and by column. */
export const asStaff = <T>(userId: string, run: (tx: Tx) => Promise<T>) =>
  inContext("escarla_staff", userId, run);

/**
 * Trusted work that belongs to no one: sign-up, provider callbacks, scheduled jobs. Bypasses row
 * security, so every call site must have established for itself that the work is allowed.
 */
export const asSystem = <T>(run: (tx: Tx) => Promise<T>) => inContext("service_role", null, run);

/** Runs once the surrounding transaction has committed, and not at all if it rolls back. */
export function afterCommit(task: () => unknown): void {
  const current = scope.getStore();
  if (!current) throw new Error("afterCommit() was called outside a database context");
  current.after.push(task);
}

/** Calls a function in the app schema: `await call<boolean>(tx, sql`app.mark_read(${id})`)`. */
export async function call<T>(tx: Tx, expression: RawBuilder<unknown>): Promise<T> {
  const result = await sql<{ value: T }>`select ${expression} as value`.execute(tx);
  return result.rows[0]!.value;
}

/** Reads rows from a set-returning function in the app schema. */
export async function rowsOf<T>(tx: Tx, expression: RawBuilder<unknown>): Promise<T[]> {
  const result = await sql<T>`select * from ${expression}`.execute(tx);
  return result.rows;
}

export { sql };
