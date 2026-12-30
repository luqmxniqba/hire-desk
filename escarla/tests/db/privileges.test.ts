import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { asMember, asStaff, asSystem, database, sql } from "@/server/db";
import { colleague, newColleague, refusal, sample } from "../support/people";

/**
 * What each database role can touch, written out in full. A new table, column or function is out of
 * reach until somebody adds it here on purpose.
 */

const names = async (query: Promise<{ rows: { name: string }[] }>) => (await query).rows.map((row) => row.name);

async function functionsFor(role: string): Promise<string[]> {
  return names(
    sql<{ name: string }>`select proname as name from pg_proc
      where pronamespace = 'app'::regnamespace and has_function_privilege(${role}, oid, 'execute') order by 1`.execute(await database()),
  );
}

/** "table: select update(one,two)" for everything a role can do. */
async function tablesFor(role: string): Promise<string[]> {
  return names(
    sql<{ name: string }>`
      select c.relname || ': ' || string_agg(x.privilege || case when has_table_privilege(${role}, c.oid, x.privilege) then '' else '(' || (
        select string_agg(a.attname, ',' order by a.attname) from pg_attribute a
        where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and has_column_privilege(${role}, c.oid, a.attnum, x.privilege)
      ) || ')' end, ' ' order by x.privilege) as name
      from pg_class c cross join (values ('select'), ('insert'), ('update'), ('delete')) x(privilege)
      where c.relnamespace = 'app'::regnamespace and c.relkind = 'r' and (
        has_table_privilege(${role}, c.oid, x.privilege) or (x.privilege <> 'delete' and has_any_column_privilege(${role}, c.oid, x.privilege))
      )
      group by c.relname order by c.relname`.execute(await database()),
  );
}

describe("every table and function", () => {
  it("has row-level security switched on", async () => {
    const open = await names(
      sql<{ name: string }>`select relname as name from pg_class where relnamespace = 'app'::regnamespace and relkind = 'r' and not relrowsecurity`.execute(await database()),
    );
    expect(open).toEqual([]);
  });

  it("fixes its search path wherever it runs as its owner", async () => {
    const loose = await names(
      sql<{ name: string }>`select proname as name from pg_proc where pronamespace = 'app'::regnamespace and prosecdef
        and not exists (select 1 from unnest(proconfig) c where c like 'search_path=%')`.execute(await database()),
    );
    expect(loose).toEqual([]);
  });

  it("can be executed by nobody unless it was granted by name", async () => {
    const open = await names(
      sql<{ name: string }>`select p.proname as name from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
        where p.pronamespace = 'app'::regnamespace and a.grantee = 0`.execute(await database()),
    );
    expect(open).toEqual([]);
  });
});

describe("the site", () => {
  it("calls only functions that whoever is asking may call", async () => {
    const roles = { Member: "authenticated", Staff: "escarla_staff", System: "service_role" };
    const calls = new Set<string>();
    for (const file of readdirSync("src", { recursive: true, encoding: "utf8" }).filter((name) => /\.tsx?$/.test(name) && !name.includes("demo"))) {
      const code = readFileSync(`src/${file}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      // Each call belongs to the nearest asMember, asStaff or asSystem above it. A function that is handed
      // its transaction starts a new scope, and who calls that one is not known here.
      let role: keyof typeof roles | null = null;
      for (const [text, context, name] of code.matchAll(/\bas(Member|Staff|System)\(|\(\s*tx: \w+|function \w+\([^)]*\btx\b|\bapp\.([a-z_]+)\(/g)) {
        if (name) {
          if (role) calls.add(`${roles[role]} ${name}`);
        } else role = context ? (context as keyof typeof roles) : text ? null : role;
      }
    }
    expect(calls.size).toBeGreaterThan(60);
    const may = new Set(
      (await Promise.all(Object.values(roles).map(async (role) => (await functionsFor(role)).map((name) => `${role} ${name}`)))).flat(),
    );
    expect([...calls].filter((call) => !may.has(call))).toEqual([]);
  });
});

describe("somebody who has not signed in", () => {
  it("reads prices and the lists that forms are built from, and nothing else", async () => {
    expect(await tablesFor("anon")).toEqual(["areas: select", "interests: select", "plan_prices: select", "plans: select"]);
    expect(await functionsFor("anon")).toEqual(["setting", "uid"]);
  });
});

describe("a member", () => {
  it("can call only these functions", async () => {
    expect(await functionsFor("authenticated")).toEqual([
      "add_to_ticket", "block_member", "can_join_topic", "can_view_profile", "complete_onboarding", "discovery_candidates", "end_match", "end_session",
      "entitled", "find_member", "has_match", "in_conversation", "incoming_likes", "is_staff", "likes_left", "mark_read", "member_card", "my_blocks",
      "my_connections", "my_favourites", "my_notifications", "my_past_connections", "my_reports", "my_sent_likes", "my_sessions", "open_ticket",
      "other_member", "other_read_at", "pass_member", "photo_access", "public_id_of", "remove_photo", "report_priority", "reveal_attachment", "send_like", "send_message",
      "setting", "short_id", "signal_typing", "staff_can", "submit_appeal", "submit_report", "touch_activity", "uid", "unblock_member", "valid_interests",
      "view_profile", "viewer", "withdraw_like", "write_about_report",
    ]);
  });

  it("can write only these columns", async () => {
    const writes = (await tablesFor("authenticated")).flatMap((line) => {
      const [table, rest = ""] = line.split(": ");
      return rest.split(" ").filter((part) => !part.startsWith("select")).map((part) => `${table} ${part}`);
    });
    expect(writes).toEqual([
      "accounts update(country,currency,locale,onboarding_step)",
      "consents insert(document,granted,user_id,version)",
      "conversation_members update(archived_at)",
      "data_requests insert(kind,user_id)",
      "dating_preferences insert", "dating_preferences update",
      "favourites delete", "favourites insert",
      "member_private insert", "member_private update(birth_date)",
      "notification_settings insert", "notification_settings update",
      "notifications update(read_at)",
      "passes delete",
      "photos update(alt_text,audience,position)",
      "privacy_settings insert", "privacy_settings update",
      "private_notes delete", "private_notes insert", "private_notes update",
      "profile_prompts delete", "profile_prompts insert", "profile_prompts update",
      "profiles insert",
      "profiles update(area_id,display_name,field_audience,gender,gender_detail,headline,intentions,interests,introduction,languages,lifestyle,occupation,pace,pronouns,tone)",
    ]);
  });

  it("is never shown how things are stored, matched or decided", async () => {
    const readable = new Map((await tablesFor("authenticated")).map((line) => [line.split(":")[0]!, line]));
    const kept: Record<string, string[]> = {
      photos: ["storage_key", "content_hash", "perceptual_hash"],
      messages: ["body_digest"],
      message_attachments: ["storage_key", "content_hash", "perceptual_hash"],
      verifications: ["provider_reference_hash", "decided_by"],
      reports: ["case_id", "subject_id", "details", "evidence_cipher", "evidence_media"],
      enforcement_actions: ["case_id", "created_by"],
      appeals: ["decided_by"],
      refund_requests: ["decided_by"],
      support_tickets: ["priority", "assigned_to", "contact_cipher"],
      support_messages: ["author_id"],
      matches: ["ended_by"],
      promotions: ["code", "redeemed"],
    };
    for (const [table, columns] of Object.entries(kept)) {
      const line = readable.get(table)!;
      expect(line, table).toContain("select(");
      const allowed = /select\(([^)]*)\)/.exec(line)![1]!.split(",");
      for (const column of columns) expect(allowed, `${table}.${column}`).not.toContain(column);
    }
    for (const table of [
      "active_days", "audit_log", "authority_reports", "case_events", "denied_identifiers", "email_outbox", "job_runs", "kept_conversations", "marketing_spend", "media_deletions", "metrics_daily",
      "metrics_monthly", "moderation_cases", "rate_limits", "recovery_codes", "removed_pictures", "retention_policies", "retention_runs", "risk_signals", "role_permissions",
      "settings", "staff",
    ]) {
      expect(readable.has(table), table).toBe(false);
    }
  });

  it("sees only rows of their own, whatever is asked for", async () => {
    const me = sample("clara");
    const everything = await asMember(me, async (tx) => ({
      accounts: await tx.selectFrom("accounts").select("id").execute(),
      birthDates: await tx.selectFrom("member_private").select("user_id as id").execute(),
      profiles: await tx.selectFrom("profiles").select("user_id as id").execute(),
      photos: await tx.selectFrom("photos").select("user_id as id").execute(),
      privacy: await tx.selectFrom("privacy_settings").select("user_id as id").execute(),
      checks: await tx.selectFrom("verifications").select("user_id as id").execute(),
      likes: await tx.selectFrom("likes").select("from_user as id").execute(),
      favourites: await tx.selectFrom("favourites").select("user_id as id").execute(),
      blocks: await tx.selectFrom("blocks").select("blocker_id as id").execute(),
      seats: await tx.selectFrom("conversation_members").select("user_id as id").execute(),
      notifications: await tx.selectFrom("notifications").select("user_id as id").execute(),
      payments: await tx.selectFrom("payments").select("user_id as id").execute(),
      memberships: await tx.selectFrom("subscriptions").select("user_id as id").execute(),
    }));
    for (const [table, rows] of Object.entries(everything)) {
      expect(rows.length === 0 || rows.every((row) => row.id === me), table).toBe(true);
    }
    expect(everything.accounts).toHaveLength(1);
    expect(everything.payments.length).toBeGreaterThan(0);
  });

  it("cannot give themselves a status, a plan, a verified badge or a staff role", async () => {
    const me = sample("imogen");
    const attempts = [
      () => asMember(me, (tx) => tx.updateTable("accounts").set({ status: "active" }).where("id", "=", me).execute()),
      () => asMember(me, (tx) => tx.updateTable("verifications").set({ status: "verified" }).where("user_id", "=", me).execute()),
      () => asMember(me, (tx) => tx.updateTable("subscriptions").set({ plan_slug: "elite" }).where("user_id", "=", me).execute()),
      () => asMember(me, (tx) => tx.insertInto("staff").values({ user_id: me, role: "owner", display_name: "Me", created_by: me }).execute()),
      () => asMember(me, (tx) => tx.updateTable("photos").set({ status: "approved" }).where("user_id", "=", me).execute()),
      () => asMember(me, (tx) => sql`select app.purge_account(${sample("clara")}::uuid)`.execute(tx)),
      () => asMember(me, (tx) => sql`select app.settle_account(${me}::uuid)`.execute(tx)),
      () => asMember(me, (tx) => sql`select email from auth.users`.execute(tx)),
    ];
    for (const attempt of attempts) expect(await refusal(attempt())).toBe("no_privilege");
  });

  it("cannot write a row in somebody else’s name", async () => {
    const [me, other] = [sample("imogen"), sample("theo")];
    expect(await refusal(asMember(me, (tx) => tx.insertInto("consents").values({ user_id: other, document: "marketing", version: "x", granted: true }).execute()))).toBe("no_privilege");
    const changed = await asMember(me, (tx) => tx.updateTable("profiles").set({ headline: "Changed" }).where("user_id", "=", other).executeTakeFirst());
    expect(Number(changed.numUpdatedRows)).toBe(0);
  });
});

describe("a colleague", () => {
  it("can call only these functions", async () => {
    expect(await functionsFor("escarla_staff")).toEqual([
      "ask_for_check", "current_mrr_minor", "decide_appeal", "decide_refund", "decide_verification", "enforce", "find_account", "in_pounds", "is_staff", "name_subject",
      "open_photographs", "pass_to_safety", "read_evidence", "read_held_message", "record_authority_report", "release_message", "removal_due",
      "reply_to_ticket", "reveal_contact", "review_photo", "review_signal", "save_promotion", "set_price", "set_retention", "set_staff", "setting", "staff_can", "staff_member_overview", "take_down", "uid",
      "update_case", "verify_audit_chain", "write_audit", "write_to_reporter",
    ]);
  });

  it("can write nothing directly except a suggested summary", async () => {
    const writes = (await tablesFor("escarla_staff")).filter((line) => / (insert|update|delete)|: (insert|update|delete)/.test(line));
    expect(writes).toEqual(["moderation_cases: select update(suggested_summary)"]);
  });

  it("has no way to browse what members keep private, even as the owner", async () => {
    const tables = (await tablesFor("escarla_staff")).map((line) => line.split(":")[0]!);
    for (const table of ["member_private", "likes", "favourites", "passes", "blocks", "matches", "conversations", "conversation_members", "private_notes", "message_attachments", "account_activity", "consents", "dating_preferences", "privacy_settings", "removed_pictures", "kept_conversations"]) {
      expect(tables, table).not.toContain(table);
    }
    const attempts = [
      () => asStaff(colleague.owner, (tx) => sql`select body_cipher from app.messages`.execute(tx)),
      () => asStaff(colleague.owner, (tx) => sql`select evidence_cipher from app.reports`.execute(tx)),
      () => asStaff(colleague.owner, (tx) => sql`select birth_date from app.member_private`.execute(tx)),
      () => asStaff(colleague.owner, (tx) => sql`select storage_key from app.photos`.execute(tx)),
      () => asStaff(colleague.owner, (tx) => sql`select email from auth.users`.execute(tx)),
      () => asStaff(colleague.owner, (tx) => sql`select payload from app.email_outbox`.execute(tx)),
      () => asStaff(colleague.owner, (tx) => sql`select app.has_match(${sample("clara")}::uuid, ${sample("theo")}::uuid)`.execute(tx)),
    ];
    for (const attempt of attempts) expect(await refusal(attempt())).toBe("no_privilege");
  });

  it("sees rows only where their role calls for it", async () => {
    const count = (who: string, table: "accounts" | "moderation_cases" | "support_tickets" | "payments" | "metrics_daily" | "audit_log" | "retention_policies" | "risk_signals" | "messages") =>
      asStaff(who, async (tx) => Number((await tx.selectFrom(table).select((eb) => eb.fn.countAll<string>().as("n")).executeTakeFirstOrThrow()).n) > 0);
    const expected = {
      owner: ["accounts", "moderation_cases", "support_tickets", "payments", "metrics_daily", "audit_log", "retention_policies", "risk_signals", "messages"],
      safety_lead: ["accounts", "moderation_cases", "support_tickets", "metrics_daily", "audit_log", "risk_signals", "messages"],
      moderator: ["accounts", "moderation_cases", "risk_signals", "messages"],
      support: ["accounts", "support_tickets", "payments"],
      finance: ["payments", "metrics_daily"],
      analyst: ["metrics_daily"],
    } as const;
    for (const [role, visible] of Object.entries(expected) as [keyof typeof expected, readonly string[]][]) {
      const seen: string[] = [];
      for (const table of expected.owner) if (await count(colleague[role], table)) seen.push(table);
      expect(seen, role).toEqual(visible);
    }
  });

  it("loses everything the moment their access ends, and a member never had it", async () => {
    const seen = async (who: string) => {
      const rows = await asStaff(who, (tx) => tx.selectFrom("accounts").select("id").execute());
      const overview = await refusal(asStaff(who, (tx) => sql`select app.staff_member_overview(${sample("theo")}::uuid)`.execute(tx)));
      return { rows: rows.length > 0, overview };
    };
    const left = await newColleague("owner");
    expect(await seen(left)).toEqual({ rows: true, overview: "allowed" });
    await asSystem((tx) => tx.updateTable("staff").set({ active: false }).where("user_id", "=", left).execute());
    expect(await seen(left)).toEqual({ rows: false, overview: "not_permitted" });
    expect(await seen(sample("clara"))).toEqual({ rows: false, overview: "not_permitted" });
  });
});
