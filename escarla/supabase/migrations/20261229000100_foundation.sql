-- Foundation: schema, roles, enumerated types and the helpers every policy relies on.
--
-- All application tables live in the "app" schema. It is deliberately not one of the schemas the
-- Supabase Data API exposes, so a leaked publishable key plus a member's token still cannot reach
-- a table directly. The server is the only way in, and row-level security applies behind it.

create schema if not exists app;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'escarla_staff') then
    create role escarla_staff nologin noinherit;
  end if;
end
$$;

-- The login role that runs migrations must be able to step down into each context.
do $$
begin
  execute format('grant escarla_staff to %I', current_user);
exception when others then
  raise notice 'escarla_staff grant skipped: %', sqlerrm;
end
$$;

revoke all on schema app from public;
grant usage on schema app to anon, authenticated, service_role, escarla_staff;

-- PostgreSQL lets anyone execute a new function by default, and a per-schema default cannot take
-- that back. 20261229001000_platform_services.sql revokes it from every function once they exist,
-- leaving only the explicit grants; tests/db/privileges.test.ts checks the result.
alter default privileges in schema app grant all on tables to service_role;
alter default privileges in schema app grant all on sequences to service_role;
alter default privileges in schema app grant execute on functions to service_role;

-- Enumerated types ---------------------------------------------------------------------------

create type app.account_status as enum (
  'onboarding', 'active', 'paused', 'restricted', 'suspended', 'banned', 'deletion_scheduled'
);
create type app.gender as enum ('woman', 'man', 'non_binary', 'self_described');
create type app.audience as enum ('everyone', 'connections', 'hidden');
create type app.location_precision as enum ('area', 'region', 'country');
create type app.photo_status as enum ('pending', 'approved', 'rejected');
-- 'requested': the team has asked for a check, and it hasn't been answered yet.
create type app.verification_status as enum (
  'requested', 'started', 'needs_review', 'verified', 'failed', 'expired'
);
create type app.consent_document as enum (
  'terms', 'privacy', 'community', 'sensitive_data', 'marketing', 'immediate_service'
);
create type app.match_status as enum ('active', 'ended');
create type app.message_kind as enum ('text', 'image', 'system');
create type app.message_state as enum ('delivered', 'held', 'removed');
create type app.report_category as enum (
  'underage', 'immediate_danger', 'coercion_or_trafficking', 'intimate_image_abuse',
  'soliciting_payment', 'scam_or_fraud', 'impersonation', 'stolen_photographs',
  'harassment', 'hate', 'unwanted_images', 'other'
);
create type app.report_status as enum ('open', 'in_review', 'resolved', 'dismissed');
create type app.priority as enum ('routine', 'urgent', 'emergency');
create type app.case_status as enum ('open', 'in_review', 'escalated', 'closed');
create type app.enforcement_kind as enum (
  'warning', 'restriction', 'suspension', 'ban', 'photo_removal', 'reinstatement'
);
create type app.appeal_status as enum ('submitted', 'in_review', 'upheld', 'overturned');
create type app.signal_kind as enum (
  'payment_solicitation', 'duplicate_photo', 'removed_picture', 'velocity', 'copied_messages', 'suspicious_link',
  'off_platform_pressure', 'possible_minor', 'coercive_language', 'profile_text'
);
create type app.signal_status as enum ('open', 'actioned', 'dismissed');
create type app.billing_interval as enum ('month', 'year');
create type app.subscription_status as enum ('active', 'past_due', 'cancelling', 'ended');
create type app.payment_status as enum ('succeeded', 'failed', 'refunded', 'partially_refunded');
create type app.refund_kind as enum ('cooling_off', 'billing_error', 'goodwill');
create type app.refund_status as enum ('submitted', 'approved', 'declined', 'paid');
create type app.staff_role as enum (
  'owner', 'safety_lead', 'moderator', 'support', 'finance', 'analyst'
);
create type app.ticket_status as enum ('open', 'waiting_on_member', 'resolved');
create type app.actor_kind as enum ('member', 'staff', 'system');

-- Request context ----------------------------------------------------------------------------

-- The signed-in user, taken from claims the server sets for the duration of one transaction.
create function app.uid() returns uuid
language sql stable
set search_path = ''
as $$
  select nullif(
    coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb ->> 'sub', ''
  )::uuid
$$;
grant execute on function app.uid() to anon, authenticated, escarla_staff;

create function app.touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- Short, unguessable identifiers for anything that appears in a URL. No look-alike characters.
create function app.short_id(p_length integer default 12) returns text
language sql volatile
set search_path = ''
as $$
  select string_agg(
    substr('23456789abcdefghjkmnpqrstuvwxyz', 1 + (get_byte(b.bytes, i) % 31), 1), ''
  )
  from (
    select decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex') as bytes
  ) b, generate_series(0, least(p_length, 32) - 1) as i
$$;

-- Reference data -----------------------------------------------------------------------------

create table app.settings (
  key text primary key,
  value jsonb not null,
  description text not null default '',
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create function app.setting(p_key text) returns jsonb
language sql stable security definer
set search_path = ''
as $$ select value from app.settings where key = p_key $$;
grant execute on function app.setting(text) to anon, authenticated, escarla_staff;

create table app.areas (
  id text primary key,
  -- Keyed by locale, with "en" always present: {"en": "Seville", "es": "Sevilla"}.
  names jsonb not null check (names ? 'en'),
  regions jsonb not null check (regions ? 'en'),
  country char(2) not null,
  -- Centre of a broad area, rounded to one decimal place (about 11 km). Never a member's position.
  latitude numeric(4, 1) not null,
  longitude numeric(4, 1) not null,
  position integer not null default 100
);

create table app.interests (
  slug text primary key check (slug ~ '^[a-z_]{2,40}$'),
  category text not null,
  position integer not null default 100
);

create function app.valid_interests(p_values text[]) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select not exists (
    select 1 from unnest(p_values) as v where v not in (select slug from app.interests)
  )
$$;
