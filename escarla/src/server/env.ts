import "server-only";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";

/**
 * Configuration is read once, validated, and never guessed at.
 *
 * With no credentials the application runs as a clearly labelled demonstration. As soon as any
 * live credential is present every one of them is required, so a half-configured deployment stops
 * at start-up instead of quietly mixing real members with simulated services.
 */

const optional = z.preprocess((value) => (value === "" ? undefined : value), z.string().optional());

const schema = z.object({
  ESCARLA_MODE: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["demo", "live"]).optional()),
  ESCARLA_DATA_DIR: optional,
  SITE_URL: optional,
  DATABASE_URL: optional,
  /** Read by src/server/db/connection.ts, which the scripts share. */
  DATABASE_CA_CERT: optional,
  SUPABASE_URL: optional,
  SUPABASE_PUBLISHABLE_KEY: optional,
  SUPABASE_SECRET_KEY: optional,
  APP_SECRET: optional,
  APP_ENCRYPTION_KEYS: optional,
  CRON_SECRET: optional,
  VERIFICATION_PROVIDER: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["simulated", "none"]).optional()),
  BILLING_PROVIDER: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["simulated", "none"]).optional()),
  ALLOW_SIMULATED_PROVIDERS: optional,
  ANTHROPIC_API_KEY: optional,
  ASSIST_MODEL: optional,
  RESEND_API_KEY: optional,
  EMAIL_FROM: optional,
  EMAIL_API_URL: optional,
  SAFETY_ALERT_EMAIL: optional,
});

export class ConfigurationError extends Error {
  override name = "ConfigurationError";
}

type EncryptionKeys = { current: string; keys: ReadonlyMap<string, Buffer> };

function parseEncryptionKeys(value: string): EncryptionKeys {
  const keys = new Map<string, Buffer>();
  let current = "";
  for (const entry of value.split(",").map((part) => part.trim())) {
    const [id = "", encoded = ""] = entry.split(":");
    const key = Buffer.from(encoded, "base64");
    if (!/^[a-z0-9]{1,8}$/.test(id) || key.length !== 32) {
      throw new ConfigurationError(
        "APP_ENCRYPTION_KEYS must look like v1:<base64 of 32 bytes>, newest first, comma separated.",
      );
    }
    current ||= id;
    keys.set(id, key);
  }
  return { current, keys };
}

/** One address or several. A typing mistake here would only show in an emergency, so it stops the start. */
function parseAlertAddresses(value: string | undefined): string[] {
  const addresses = (value ?? "").split(",").map((address) => address.trim()).filter(Boolean);
  if (!addresses.every((address) => z.email().safeParse(address).success)) {
    throw new ConfigurationError("SAFETY_ALERT_EMAIL must be an email address, or several separated by commas.");
  }
  return addresses;
}

/** A secret for this machine's demonstration only, kept beside the demonstration database. */
function localSecret(dataDir: string): Buffer {
  const file = path.join(dataDir, "secret");
  if (existsSync(file)) return Buffer.from(readFileSync(file, "utf8"), "base64");
  const secret = randomBytes(32);
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(file, secret.toString("base64"), { mode: 0o600 });
  return secret;
}

function load() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    throw new ConfigurationError(`Invalid configuration: ${z.prettifyError(parsed.error)}`);
  }
  const raw = parsed.data;
  const serverless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  const hasLiveCredential = Boolean(raw.SUPABASE_URL || raw.SUPABASE_SECRET_KEY || raw.SUPABASE_PUBLISHABLE_KEY);
  const mode = raw.ESCARLA_MODE ?? (hasLiveCredential ? "live" : "demo");
  const dataDir = raw.ESCARLA_DATA_DIR
    ? path.resolve(raw.ESCARLA_DATA_DIR)
    : serverless
      ? path.join(os.tmpdir(), "escarla")
      : path.join(/* turbopackIgnore: true */ process.cwd(), ".data");
  const siteUrl = (
    raw.SITE_URL ??
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "http://localhost:3000")
  ).replace(/\/$/, "");
  if (raw.ANTHROPIC_API_KEY && !raw.ASSIST_MODEL) {
    throw new ConfigurationError("ANTHROPIC_API_KEY is set, so ASSIST_MODEL must name the model to use.");
  }
  const simulatedAllowed = mode === "demo" || raw.ALLOW_SIMULATED_PROVIDERS === "true";

  const shared = {
    siteUrl,
    dataDir,
    serverless,
    production: process.env.NODE_ENV === "production",
    cronSecret: raw.CRON_SECRET,
    assist:
      raw.ANTHROPIC_API_KEY && raw.ASSIST_MODEL
        ? { apiKey: raw.ANTHROPIC_API_KEY, model: raw.ASSIST_MODEL }
        : null,
    email:
      raw.RESEND_API_KEY && raw.EMAIL_FROM
        ? { apiKey: raw.RESEND_API_KEY, from: raw.EMAIL_FROM, url: raw.EMAIL_API_URL ?? "https://api.resend.com/emails" }
        : null,
    safetyAlertEmails: parseAlertAddresses(raw.SAFETY_ALERT_EMAIL),
  };

  if (mode === "demo") {
    const secret = raw.APP_SECRET ? Buffer.from(raw.APP_SECRET, "utf8") : localSecret(dataDir);
    return {
      ...shared,
      mode,
      databaseUrl: raw.DATABASE_URL ?? null,
      supabase: null,
      secret,
      encryption: raw.APP_ENCRYPTION_KEYS
        ? parseEncryptionKeys(raw.APP_ENCRYPTION_KEYS)
        : ({ current: "demo", keys: new Map([["demo", padTo32(secret)]]) } satisfies EncryptionKeys),
      verificationProvider: "simulated" as const,
      billingProvider: "simulated" as const,
    };
  }

  // On somebody's own machine there is nobody to write to: the server prints each email instead.
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(siteUrl);
  const required = [
    "SITE_URL",
    "DATABASE_URL",
    "SUPABASE_URL",
    "SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_SECRET_KEY",
    "APP_SECRET",
    "APP_ENCRYPTION_KEYS",
    "CRON_SECRET",
    ...(local ? [] : (["RESEND_API_KEY", "EMAIL_FROM"] as const)),
  ] as const;
  const missing = required.filter((key) => !raw[key]);
  if (missing.length > 0) {
    throw new ConfigurationError(
      `Escarla is configured for live use but is missing: ${missing.join(", ")}. ` +
        "Remove every live credential to run the demonstration instead.",
    );
  }
  if (!local && !siteUrl.startsWith("https://")) {
    throw new ConfigurationError("SITE_URL must begin with https://, or members' sign-in would travel in the clear.");
  }
  // One of these is sent to every browser, so a mix-up would hand out full access to everything.
  if (!raw.SUPABASE_PUBLISHABLE_KEY!.startsWith("sb_publishable_") || !raw.SUPABASE_SECRET_KEY!.startsWith("sb_secret_")) {
    throw new ConfigurationError(
      "SUPABASE_PUBLISHABLE_KEY must begin with sb_publishable_ and SUPABASE_SECRET_KEY with sb_secret_. " +
        "The older anon and service_role keys are not accepted.",
    );
  }
  if (raw.APP_SECRET!.length < 32) {
    throw new ConfigurationError("APP_SECRET must be at least 32 characters.");
  }
  if (!simulatedAllowed && (raw.VERIFICATION_PROVIDER === "simulated" || raw.BILLING_PROVIDER === "simulated")) {
    throw new ConfigurationError(
      "Simulated identity checks and payments are not allowed in live mode. " +
        "On a private staging site only, set ALLOW_SIMULATED_PROVIDERS=true.",
    );
  }

  return {
    ...shared,
    mode,
    databaseUrl: raw.DATABASE_URL!,
    supabase: {
      url: raw.SUPABASE_URL!.replace(/\/$/, ""),
      publishableKey: raw.SUPABASE_PUBLISHABLE_KEY!,
      secretKey: raw.SUPABASE_SECRET_KEY!,
    },
    secret: Buffer.from(raw.APP_SECRET!, "utf8"),
    encryption: parseEncryptionKeys(raw.APP_ENCRYPTION_KEYS!),
    verificationProvider: raw.VERIFICATION_PROVIDER ?? ("none" as const),
    billingProvider: raw.BILLING_PROVIDER ?? ("none" as const),
  };
}

function padTo32(secret: Buffer): Buffer {
  return secret.length >= 32 ? secret.subarray(0, 32) : Buffer.concat([secret, Buffer.alloc(32 - secret.length)]);
}

export type Environment = ReturnType<typeof load>;

let cached: Environment | undefined;
export function env(): Environment {
  return (cached ??= load());
}

export const isDemo = () => env().mode === "demo";
