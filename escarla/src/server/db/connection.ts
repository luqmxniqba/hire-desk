import type { PoolConfig } from "pg";

const thisMachine = new Set(["localhost", "127.0.0.1", "[::1]", ""]);

/**
 * How to reach a PostgreSQL server, for the application and for the scripts.
 *
 * Unless the server runs on this machine the connection is encrypted and the server has to prove
 * who it is, whatever the address says. A provider that signs its own certificates, as Supabase
 * does, needs its authority in DATABASE_CA_CERT. Only "sslmode=disable" turns this off, for a
 * database on a private network of your own.
 */
export function connectionTo(address: string): Pick<PoolConfig, "connectionString" | "ssl"> {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    // Without the address itself, which has a password in it.
    throw new Error("DATABASE_URL is not a valid address. Special characters in the password must be percent-encoded.");
  }
  const plain = url.searchParams.get("sslmode") === "disable" || thisMachine.has(url.hostname);
  // The driver would let these overrule what is decided here.
  for (const name of [...url.searchParams.keys()]) {
    if (name.startsWith("ssl") || name === "uselibpqcompat") url.searchParams.delete(name);
  }
  const authority = process.env.DATABASE_CA_CERT?.trim().replaceAll("\\n", "\n");
  return { connectionString: url.toString(), ssl: plain ? false : { ca: authority || undefined } };
}
