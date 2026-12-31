import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

export type SqlExecutor = (sql: string) => Promise<unknown>;

const root = () => path.join(/* turbopackIgnore: true */ process.cwd(), "supabase");

export type MigrationFile = { version: string; name: string; sql: string };

/** Every migration in order. The same files are applied to Supabase by `supabase db push`. */
export async function readMigrations(): Promise<MigrationFile[]> {
  const directory = path.join(root(), "migrations");
  const files = (await readdir(directory)).filter((file) => file.endsWith(".sql")).sort();
  return Promise.all(
    files.map(async (file) => {
      const [version = "", ...rest] = file.replace(/\.sql$/, "").split("_");
      return { version, name: rest.join("_"), sql: await readFile(path.join(directory, file), "utf8") };
    }),
  );
}

/** Roles and the auth schema that Supabase provides and plain PostgreSQL does not. */
export async function readLocalBootstrap(): Promise<string> {
  return readFile(path.join(root(), "local", "bootstrap.sql"), "utf8");
}
