-- Only for plain PostgreSQL: the embedded demonstration database, a hosted demonstration, and the
-- test suite. Supabase already provides everything in this file, so it is never run there.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    begin
      create role service_role nologin noinherit bypassrls;
    exception when insufficient_privilege then
      -- Most hosts keep that to themselves. The policies migration makes up for it.
      create role service_role nologin noinherit;
    end;
  end if;
  -- The server changes into one of these for the length of each transaction.
  execute format('grant anon, authenticated, service_role to %I', current_user);
end
$$;

create schema if not exists auth;

-- The subset of Supabase's auth.users that the application relies on.
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  email_confirmed_at timestamptz,
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant usage on schema auth to authenticated, service_role;
grant select, insert, update, delete on auth.users to service_role;

-- Stand-in for a managed authentication service. Used only when Supabase Auth is not configured.
create schema if not exists auth_local;
grant usage on schema auth_local to service_role;

create table if not exists auth_local.credentials (
  user_id uuid primary key references auth.users (id) on delete cascade,
  password_hash text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists auth_local.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  aal text not null default 'aal1' check (aal in ('aal1', 'aal2')),
  user_agent text,
  ip_prefix text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists sessions_user_idx on auth_local.sessions (user_id);

create table if not exists auth_local.totp_factors (
  user_id uuid primary key references auth.users (id) on delete cascade,
  secret_cipher text not null,
  confirmed_at timestamptz,
  last_used_step bigint,
  created_at timestamptz not null default now()
);

create table if not exists auth_local.email_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  purpose text not null check (purpose in ('signup', 'recovery', 'email_change')),
  code_hash text not null,
  new_email text,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists email_codes_user_idx on auth_local.email_codes (user_id, purpose);

grant select, insert, update, delete on all tables in schema auth_local to service_role;
