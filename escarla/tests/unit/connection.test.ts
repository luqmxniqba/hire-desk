import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionDays, withinSession } from "@/server/auth/cookie-names";
import { visitorHeaders } from "@/server/auth/visitor";
import { connectionTo } from "@/server/db/connection";

afterEach(() => vi.unstubAllEnvs());

describe("reaching the database", () => {
  const remote = "postgresql://postgres.ref:p%40ss%23word@aws-0-eu-west-2.pooler.example.com:6543/postgres";

  it("is always encrypted and checked, whatever the address says", () => {
    vi.stubEnv("DATABASE_CA_CERT", "");
    for (const ending of ["", "?sslmode=require", "?sslmode=no-verify", "?sslmode=prefer&uselibpqcompat=true", "?ssl=0"]) {
      const { connectionString, ssl } = connectionTo(remote + ending);
      expect(connectionString, ending).toBe(remote);
      // An empty authority means the machine's own list, not "anybody".
      expect(ssl, ending).toEqual({ ca: undefined });
    }
  });

  it("trusts the provider's own authority when it is given, in either way of writing it", () => {
    vi.stubEnv("DATABASE_CA_CERT", "-----BEGIN CERTIFICATE-----\\nabc\\n-----END CERTIFICATE-----");
    expect(connectionTo(remote).ssl).toEqual({ ca: "-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----" });
  });

  it("is plain only on this machine, or where somebody has said so", () => {
    expect(connectionTo("postgresql://postgres:postgres@127.0.0.1:54322/postgres").ssl).toBe(false);
    expect(connectionTo("postgresql://postgres:postgres@localhost/escarla").ssl).toBe(false);
    const own = connectionTo("postgresql://postgres:postgres@db:5432/escarla?sslmode=disable&application_name=escarla");
    expect(own).toEqual({ connectionString: "postgresql://postgres:postgres@db:5432/escarla?application_name=escarla", ssl: false });
  });

  it("does not repeat a mistyped address, which has a password in it", () => {
    expect(() => connectionTo("postgresql://postgres:hunter#2@host:not-a-port/db")).toThrow(/^DATABASE_URL is not a valid address/);
    expect(() => connectionTo("postgresql://postgres:hunter#2@host:not-a-port/db")).not.toThrow(/hunter/);
  });
});

describe("what the sign-in service is told about a visitor", () => {
  it("is their own address and device, not the server's", () => {
    const headers = new Headers({ "x-real-ip": "203.0.113.9", "x-forwarded-for": "198.51.100.1, 10.0.0.1", "user-agent": "Mozilla/5.0 (iPhone)" });
    expect(visitorHeaders(headers)).toEqual({ "sb-forwarded-for": "203.0.113.9", "user-agent": "Mozilla/5.0 (iPhone)" });
    headers.delete("x-real-ip");
    expect(visitorHeaders(headers)["sb-forwarded-for"]).toBe("198.51.100.1");
    expect(visitorHeaders(new Headers())).toEqual({});
  });

  it("does not outlast the time the cookie policy gives", () => {
    const month = sessionDays * 86_400;
    expect(withinSession({ maxAge: 400 * 86_400, path: "/" })).toEqual({ maxAge: month, path: "/" });
    expect(withinSession({ maxAge: 60 })).toEqual({ maxAge: 60 });
    // Zero is how a cookie is taken away.
    expect(withinSession({ maxAge: 0 })).toEqual({ maxAge: 0 });
  });
});
