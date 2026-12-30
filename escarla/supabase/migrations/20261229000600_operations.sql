-- Operations: support, retention, rate limits, email, data requests and aggregate metrics.

-- Files live outside the database, so deleting a row cannot delete them. However a row goes
-- (a member's choice, retention, erasure), its file's key is left here for the application to act on.
create table app.media_deletions (
  storage_key text primary key,
  queued_at timestamptz not null default now()
);

create function app.queue_media_deletion() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into app.media_deletions (storage_key) values (old.storage_key) on conflict do nothing;
  return null;
end
$$;
create trigger photos_queue_file after delete on app.photos
  for each row execute function app.queue_media_deletion();
create trigger attachments_queue_file after delete on app.message_attachments
  for each row execute function app.queue_media_deletion();

create sequence app.ticket_ref_seq start 2001;

create table app.support_tickets (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default ('EH-' || nextval('app.ticket_ref_seq')::text),
  -- Empty when the message came through the public contact form from someone without an account.
  user_id uuid references app.accounts (id) on delete cascade,
  contact_name text check (char_length(contact_name) between 1 and 80),
  contact_cipher text,
  locale text not null default 'en',
  -- Set when it is about a safety case. Only the people who may read the case can read it, and it is
  -- deleted with the case.
  case_id uuid references app.moderation_cases (id) on delete cascade,
  topic text not null check (topic in ('account', 'membership', 'verification', 'safety', 'privacy', 'other')),
  subject text not null check (char_length(subject) between 3 and 120),
  status app.ticket_status not null default 'open',
  priority app.priority not null default 'routine',
  assigned_to uuid references app.staff (user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  first_response_at timestamptz,
  resolved_at timestamptz,
  constraint support_tickets_author check ((user_id is null) = (contact_cipher is not null))
);
create index support_tickets_queue_idx on app.support_tickets (status, priority, created_at);
create index support_tickets_user_idx on app.support_tickets (user_id, created_at desc);
create unique index support_tickets_case_idx on app.support_tickets (case_id, user_id) nulls not distinct where case_id is not null;
create trigger support_tickets_touch before update on app.support_tickets
  for each row execute function app.touch_updated_at();

create table app.support_messages (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references app.support_tickets (id) on delete cascade,
  author_kind app.actor_kind not null,
  author_id uuid,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index support_messages_ticket_idx on app.support_messages (ticket_id, created_at);

create table app.data_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.accounts (id) on delete cascade,
  kind text not null check (kind in ('export', 'deletion')),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table app.retention_policies (
  key text primary key,
  description text not null,
  retain_days integer not null check (retain_days between 0 and 3650),
  -- Where the law says how long at least. Nobody can go below it.
  least_days integer check (least_days between 1 and retain_days),
  basis text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table app.retention_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  dry_run boolean not null,
  results jsonb not null default '{}'::jsonb
);

-- Shared across every server instance, unlike an in-memory counter.
create table app.rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (bucket, window_start)
);
create index rate_limits_window_idx on app.rate_limits (window_start);

create function app.hit_rate_limit(p_bucket text, p_limit integer, p_window_seconds integer)
returns table (allowed boolean, remaining integer, retry_after_seconds integer)
language plpgsql security definer
set search_path = ''
as $$
declare
  slot timestamptz := to_timestamp(
    floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds
  );
  total integer;
begin
  insert into app.rate_limits as r (bucket, window_start, hits)
  values (p_bucket, slot, 1)
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning hits into total;

  return query select
    total <= p_limit,
    greatest(p_limit - total, 0),
    case when total <= p_limit then 0
      else ceil(extract(epoch from slot + make_interval(secs => p_window_seconds) - clock_timestamp()))::integer
    end;
end
$$;

create table app.email_outbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references app.accounts (id) on delete cascade,
  template text not null,
  locale text not null default 'en',
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'simulated')),
  attempts smallint not null default 0,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index email_outbox_queue_idx on app.email_outbox (created_at) where status = 'queued';
create index email_outbox_user_idx on app.email_outbox (user_id, created_at desc);

-- Aggregates only. Nothing here can be traced to a person, so it can be kept for trends.
create table app.metrics_daily (
  day date primary key,
  daily_active integer not null default 0,
  monthly_active integer not null default 0,
  registrations_started integer not null default 0,
  registrations_completed integer not null default 0,
  verifications_started integer not null default 0,
  verifications_passed integer not null default 0,
  likes integer not null default 0,
  matches integer not null default 0,
  messages integer not null default 0,
  reports integer not null default 0,
  is_demo boolean not null default false
);

create table app.metrics_monthly (
  month date primary key check (extract(day from month) = 1),
  recurring_revenue_minor bigint not null default 0,
  paying_members integer not null default 0,
  new_paying_members integer not null default 0,
  churned_members integer not null default 0,
  onboarded_members integer not null default 0,
  marketing_spend_minor bigint not null default 0,
  retained_after_30_days numeric(5, 4),
  cases_opened integer not null default 0,
  cases_closed integer not null default 0,
  -- Middle values, so one case left over a holiday doesn't hide how the rest went.
  first_response_minutes integer,
  resolution_minutes integer,
  first_response_on_time numeric(5, 4),
  is_demo boolean not null default false
);

-- When each piece of scheduled work last ran, and how it went.
create table app.job_runs (
  id bigint generated always as identity primary key,
  job text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean,
  detail text not null default ''
);
create index job_runs_job_idx on app.job_runs (job, started_at desc);

create table app.marketing_spend (
  month date not null check (extract(day from month) = 1),
  channel text not null,
  amount_minor bigint not null check (amount_minor >= 0),
  primary key (month, channel)
);
