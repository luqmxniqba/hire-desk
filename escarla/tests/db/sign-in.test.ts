import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { openAccount } from "@/server/account";
import { asSystem, call, rowsOf, sql } from "@/server/db";
import { keyedHash } from "@/server/crypto";
import { colleague, newMember, signIns } from "../support/people";

vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => new Map() }));

const signIn = async (email: string, confirmed: boolean) => {
  const id = randomUUID();
  await signIns(sql`insert into auth.users (id, email, email_confirmed_at) values (${id}::uuid, ${email}, ${confirmed ? sql`now()` : null})`);
  return id;
};
const makeOwner = async (email: string, name: string) =>
  (await signIns<{ said: string }>(sql`select app.make_first_owner(${email}, ${name}) as said`))[0]!.said;

describe("who an address belongs to", () => {
  it("is known to the server, with whether it was ever confirmed", async () => {
    const [a, b] = [`${randomUUID()}@example.test`, `${randomUUID()}@example.test`];
    const [known, waiting] = [await signIn(a, true), await signIn(b, false)];
    const ask = (email: string) => asSystem((tx) => rowsOf(tx, sql`app.sign_in_for(${email})`));
    expect(await ask(` ${a.toUpperCase()} `)).toEqual([{ id: known, confirmed: true }]);
    expect(await ask(b)).toEqual([{ id: waiting, confirmed: false }]);
    expect(await ask("nobody@example.test")).toEqual([]);
  });

  it("does not let somebody who was removed open an account by another route", async () => {
    const email = `${randomUUID()}@example.test`;
    const id = await signIn(email, true);
    await asSystem((tx) => tx.insertInto("denied_identifiers").values({ identifier_hash: keyedHash(email, "denied:email"), kind: "email" }).execute());
    await expect(openAccount(id, "en")).rejects.toMatchObject({ key: "account_unavailable" });
    expect(await asSystem((tx) => tx.selectFrom("accounts").select("id").where("id", "=", id).execute())).toEqual([]);
  });
});

describe("sessions", () => {
  it("are cleared once they are over, and not before", async () => {
    // Supabase keeps its own; the rule is the same and is tried in tests/live.
    const local = await signIns<{ there: boolean }>(sql`select to_regclass('auth_local.sessions') is not null as there`);
    if (!local[0]!.there) return;
    const id = await newMember();
    const [open, over] = [randomUUID(), randomUUID()];
    await signIns(sql`insert into auth_local.sessions (id, user_id, expires_at) values (${open}::uuid, ${id}::uuid, now() + interval '1 day'), (${over}::uuid, ${id}::uuid, now() - interval '1 minute')`);
    expect(await asSystem((tx) => call<number>(tx, sql`app.clear_ended_sessions()`))).toBeGreaterThanOrEqual(1);
    expect(await signIns(sql`select id from auth_local.sessions where user_id = ${id}::uuid`)).toEqual([{ id: open }]);
  });
});

describe("the first owner of a new service", () => {
  it("can only be the first, and only somebody who has confirmed their address", async () => {
    await expect(makeOwner("nobody@example.test", "Somebody Else")).rejects.toThrow(/already an owner/);
    await signIns(sql`update app.staff set active = false where user_id = ${colleague.owner}::uuid`);
    try {
      const email = `${randomUUID()}@example.test`;
      await expect(makeOwner(email, "Alex Reed")).rejects.toThrow(/Nobody has registered/);
      await signIn(email, false);
      await expect(makeOwner(email, "Alex Reed")).rejects.toThrow(/Nobody has registered/);

      const id = await newMember({ onboarded: false });
      const [person] = await signIns<{ email: string }>(sql`select email from auth.users where id = ${id}::uuid`);
      await expect(makeOwner(person!.email, " ")).rejects.toThrow(/name colleagues should see/);
      expect(await makeOwner(person!.email.toUpperCase(), " Alex Reed ")).toMatch(/^Alex Reed is the owner/);
      expect(await signIns(sql`select role::text, display_name, active from app.staff where user_id = ${id}::uuid`)).toEqual([{ role: "owner", display_name: "Alex Reed", active: true }]);
      const [entry] = await signIns<{ action: string; actor_kind: string }>(sql`select action, actor_kind::text from app.audit_log where target_id = ${id} order by id desc limit 1`);
      expect(entry).toEqual({ action: "staff.first_owner", actor_kind: "system" });
      await expect(makeOwner(person!.email, "Alex Reed")).rejects.toThrow(/already an owner/);
      await signIns(sql`delete from app.staff where user_id = ${id}::uuid`);
    } finally {
      await signIns(sql`update app.staff set active = true where user_id = ${colleague.owner}::uuid`);
    }
  });

  it("is never made by the application itself", async () => {
    await expect(asSystem((tx) => call(tx, sql`app.make_first_owner('clara@demo.escarla.example', 'Clara')`))).rejects.toThrow(/permission denied/);
  });
});
