import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  interface ProvidedContext {
    prepared: string;
  }
}

/** Migrates and fills one embedded database. Each test file then works on a copy of its own. */
export default async function prepare(project: TestProject) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "escarla-prepared-"));
  project.provide("prepared", directory);
  if (!process.env.TEST_DATABASE_URL) {
    Object.assign(process.env, { ESCARLA_MODE: "demo", ESCARLA_DATA_DIR: directory, DATABASE_URL: "" });
    const { database } = await import("../../src/server/db");
    await (await database()).destroy();
  }
  return () => rm(directory, { recursive: true, force: true });
}
