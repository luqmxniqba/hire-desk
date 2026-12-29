/** Builds the demonstration database ahead of time, so the first visitor does not wait for it. */
import { database } from "../src/server/db";
import { env } from "../src/server/env";

async function main() {
  if (env().mode !== "demo") throw new Error("Refusing to seed: this environment is configured for live use.");
  const started = Date.now();
  const db = await database();
  await db.destroy();
  console.warn(`Demonstration database ready in ${((Date.now() - started) / 1000).toFixed(1)}s`);
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? `${error.name}: ${error.message}` : error);
  process.exitCode = 1;
});
