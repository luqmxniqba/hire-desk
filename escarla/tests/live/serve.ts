/**
 * Starts a live Escarla on this machine for the tests in this folder: the production build, a real
 * Supabase in containers, and a stand-in for the email service that keeps whatever it is given.
 *
 *   npx supabase@3 start      from this folder's project, once
 *   npm run test:live
 *
 * Every run empties the database first. It will only touch one on this machine that holds nobody
 * but the people these tests invent.
 */
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { Client } from "pg";

const port = process.argv[2] ?? "3220";
const site = `http://localhost:${port}`;
const postPort = Number(port) + 1;

type Status = { API_URL: string; DB_URL: string; PUBLISHABLE_KEY: string; SECRET_KEY: string };

function supabase(): Status {
  const { SUPABASE_URL, DATABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY } = process.env;
  if (SUPABASE_URL && DATABASE_URL && SUPABASE_PUBLISHABLE_KEY && SUPABASE_SECRET_KEY) {
    return { API_URL: SUPABASE_URL, DB_URL: DATABASE_URL, PUBLISHABLE_KEY: SUPABASE_PUBLISHABLE_KEY, SECRET_KEY: SUPABASE_SECRET_KEY };
  }
  return JSON.parse(execFileSync("npx", ["--yes", "supabase@3", "status", "--output-format", "json"], { encoding: "utf8" })) as Status;
}

async function emptyDatabase(url: string): Promise<void> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const { rowCount } = await client.query("select 1 from auth.users where email not like '%@example.test' limit 1");
    if (rowCount) throw new Error("That Supabase holds accounts these tests did not make. They will not touch it.");
    await client.query("delete from auth.users");
    await client.query("drop schema if exists app cascade");
    await client.query("drop table if exists supabase_migrations.schema_migrations");
  } finally {
    await client.end();
  }
}

/** Takes what the email service would be sent, and lets the tests read it. */
function postOffice(key: string): Promise<void> {
  const letters: { to: string; subject: string; text: string; html: string; key: string }[] = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", site);
    const answer = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (request.method === "GET") return answer(200, letters.filter(({ to }) => to === url.searchParams.get("to")));
    const parts: Buffer[] = [];
    request.on("data", (part: Buffer) => parts.push(part));
    request.on("end", () => {
      if (request.headers.authorization !== `Bearer ${key}`) return answer(401, {});
      const letter = JSON.parse(Buffer.concat(parts).toString("utf8")) as Omit<(typeof letters)[number], "key">;
      const id = String(request.headers["idempotency-key"]);
      // The real service answers a repeated request without sending the message twice.
      if (!letters.some((earlier) => earlier.key === id)) letters.push({ ...letter, key: id });
      answer(200, { id });
    });
  });
  return new Promise((resolve) => server.listen(postPort, "127.0.0.1", resolve));
}

async function main() {
  const { API_URL, DB_URL, PUBLISHABLE_KEY, SECRET_KEY } = supabase();
  for (const address of [API_URL, DB_URL]) {
    if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(address).hostname)) {
      throw new Error("These tests empty the database, so they only run against a Supabase on this machine.");
    }
  }
  await emptyDatabase(DB_URL);
  execFileSync("npm", ["run", "-s", "db:migrate"], { stdio: "inherit", env: { ...process.env, DATABASE_URL: DB_URL } });

  const emailKey = "re_only-for-these-tests";
  await postOffice(emailKey);
  const cronSecret = randomBytes(24).toString("hex");
  mkdirSync(".data/live", { recursive: true });
  writeFileSync(
    ".data/live/settings.json",
    JSON.stringify({ post: `http://127.0.0.1:${postPort}/emails`, supabaseUrl: API_URL, publishableKey: PUBLISHABLE_KEY, databaseUrl: DB_URL, cronSecret }),
    { mode: 0o600 },
  );

  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", port], {
    stdio: "inherit",
    env: {
      ...process.env,
      ESCARLA_MODE: "live",
      SITE_URL: site,
      // The transaction pooler, which a serverless deployment has to use, when there is one to try.
      DATABASE_URL: process.env.LIVE_TEST_POOLER_URL ?? DB_URL,
      SUPABASE_URL: API_URL,
      SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE_KEY,
      SUPABASE_SECRET_KEY: SECRET_KEY,
      APP_SECRET: randomBytes(32).toString("hex"),
      APP_ENCRYPTION_KEYS: `v1:${randomBytes(32).toString("base64")}`,
      CRON_SECRET: cronSecret,
      RESEND_API_KEY: emailKey,
      EMAIL_FROM: "Escarla <hello@example.test>",
      EMAIL_API_URL: `http://127.0.0.1:${postPort}/emails`,
      // "none" for both shows what members see before any provider is connected.
      VERIFICATION_PROVIDER: process.env.VERIFICATION_PROVIDER ?? "simulated",
      BILLING_PROVIDER: process.env.BILLING_PROVIDER ?? "simulated",
      ALLOW_SIMULATED_PROVIDERS: "true",
    },
  });
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => server.kill(signal));
  server.on("exit", (code) => process.exit(code ?? 0));
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
