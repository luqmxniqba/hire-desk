-- Trust and safety: staff, reports, cases, enforcement, appeals, risk signals and the audit log.

create table app.staff (
  user_id uuid primary key references app.accounts (id) on delete cascade,
  role app.staff_role not null,
  display_name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid
);

create table app.role_permissions (
  role app.staff_role not null,
  permission text not null check (permission ~ '^[a-z]+\.[a-z_]+$'),
  primary key (role, permission)
);

create function app.staff_can(p_permission text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from app.staff s
    join app.role_permissions rp on rp.role = s.role
    where s.user_id = app.uid() and s.active and rp.permission = p_permission
  )
$$;

create function app.is_staff() returns boolean
language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from app.staff where user_id = app.uid() and active) $$;

-- Tamper-evident, append-only record of anything consequential. Each entry's hash covers the one
-- before it, so removing or editing history breaks the chain and app.verify_audit_chain() says so.
create table app.audit_log (
  id bigint generated always as identity primary key,
  -- Its place in the chain. An entry gets it, and its hash, when the transaction that wrote it ends.
  position bigint unique,
  occurred_at timestamptz not null default clock_timestamp(),
  actor_id uuid,
  actor_kind app.actor_kind not null,
  action text not null,
  target_type text,
  target_id text,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  previous_hash text not null default '',
  hash text not null default ''
);
create index audit_log_time_idx on app.audit_log (occurred_at desc);
create index audit_log_target_idx on app.audit_log (target_type, target_id);
create index audit_log_actor_idx on app.audit_log (actor_id, occurred_at desc);

create function app.audit_row_hash(
  p_previous text, p_at timestamptz, p_actor uuid, p_kind app.actor_kind, p_action text,
  p_target_type text, p_target_id text, p_reason text, p_metadata jsonb
) returns text
language sql immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(concat_ws('|',
    p_previous, extract(epoch from p_at)::text, coalesce(p_actor::text, ''), p_kind::text, p_action,
    coalesce(p_target_type, ''), coalesce(p_target_id, ''), coalesce(p_reason, ''), p_metadata::text
  ), 'UTF8')), 'hex')
$$;

-- Entries written at the same moment have to be sealed one after the other, so everybody else's wait
-- here until this transaction is over. That's why it is the last thing a transaction does: sealing
-- any earlier would hold up colleagues, and two of them could end up waiting for each other.
create function app.seal_audit_row() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  latest record;
begin
  perform pg_advisory_xact_lock(hashtext('app.audit_log'));
  select l.position, l.hash into latest from app.audit_log l where l.position is not null order by l.position desc limit 1;
  update app.audit_log set position = coalesce(latest.position, 0) + 1, previous_hash = coalesce(latest.hash, ''),
    hash = app.audit_row_hash(coalesce(latest.hash, ''), occurred_at, actor_id, actor_kind, action, target_type,
      target_id, reason, metadata)
    where id = new.id;
  return null;
end
$$;
create constraint trigger audit_log_seal after insert on app.audit_log
  deferrable initially deferred for each row execute function app.seal_audit_row();

-- Nobody seals their own entry. After the sealing nothing about it can change, and only the retention
-- run removes any.
create function app.guard_audit_log() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  seal text[] := array['position', 'previous_hash', 'hash'];
begin
  if tg_op = 'INSERT' then
    new.position := null;
    new.previous_hash := '';
    new.hash := '';
    return new;
  elsif tg_op = 'UPDATE' then
    if old.position is null and to_jsonb(new) - seal = to_jsonb(old) - seal then return new; end if;
  elsif tg_op = 'DELETE' then
    if current_setting('app.retention_run', true) = 'on' then return old; end if;
  end if;
  raise exception 'The audit log is append-only' using errcode = 'insufficient_privilege';
end
$$;
create trigger audit_log_guard before insert or update or delete on app.audit_log
  for each row execute function app.guard_audit_log();
create trigger audit_log_keep before truncate on app.audit_log
  for each statement execute function app.guard_audit_log();

-- An entry without a place was put there behind the application's back. It counts as the one after the last.
create function app.verify_audit_chain() returns table (checked bigint, first_broken bigint)
language sql stable security definer
set search_path = ''
as $$
  with rows as (
    select coalesce(position, 1 + coalesce(max(position) over (), 0)) as place, hash, previous_hash,
      lag(hash) over (order by position) as actual_previous,
      app.audit_row_hash(previous_hash, occurred_at, actor_id, actor_kind, action, target_type,
        target_id, reason, metadata) as expected
    from app.audit_log
  )
  select count(*),
    min(place) filter (
      where hash <> expected or (actual_previous is not null and previous_hash <> actual_previous)
    )
  from rows
$$;

create function app.write_audit(
  p_action text, p_target_type text default null, p_target_id text default null,
  p_reason text default null, p_metadata jsonb default '{}'::jsonb
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.uid();
  kind app.actor_kind := 'system';
begin
  if me is not null then
    kind := case when app.is_staff() then 'staff'::app.actor_kind else 'member'::app.actor_kind end;
  end if;
  insert into app.audit_log (actor_id, actor_kind, action, target_type, target_id, reason, metadata)
  values (me, kind, p_action, p_target_type, p_target_id, p_reason, coalesce(p_metadata, '{}'::jsonb));
end
$$;

create sequence app.case_ref_seq start 1001;

create table app.moderation_cases (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default ('EC-' || nextval('app.case_ref_seq')::text),
  subject_id uuid references app.accounts (id) on delete set null,
  category app.report_category not null,
  priority app.priority not null default 'routine',
  status app.case_status not null default 'open',
  assigned_to uuid references app.staff (user_id) on delete set null,
  -- Drafted by the assistance provider to save reading time. Never a decision.
  suggested_summary text,
  outcome text,
  opened_at timestamptz not null default now(),
  first_response_at timestamptz,
  due_at timestamptz not null,
  closed_at timestamptz,
  -- Kept when whoever reported it asks us to look again, because it then needs somebody else.
  closed_by uuid,
  -- Somebody asks us to take down an intimate picture of them. By law it has to be gone by then.
  remove_by timestamptz,
  -- Reported to the authorities. Until then nothing about the person it concerns is deleted.
  keep_until timestamptz
);
create index moderation_cases_queue_idx on app.moderation_cases (status, priority, due_at);
create index moderation_cases_subject_idx on app.moderation_cases (subject_id);

create table app.reports (
  id uuid primary key default gen_random_uuid(),
  case_id uuid references app.moderation_cases (id) on delete set null,
  reporter_id uuid references app.accounts (id) on delete set null,
  subject_id uuid references app.accounts (id) on delete set null,
  category app.report_category not null,
  details text not null default '' check (char_length(details) <= 2000),
  -- For an intimate picture: whoever reports it has declared, in good faith, that they are the
  -- person in it, or act for them. Only then does the legal deadline apply.
  pictured text check (pictured in ('self', 'represented')),
  source text not null default 'profile' check (source in ('profile', 'message', 'photo', 'support')),
  message_id uuid references app.messages (id) on delete set null,
  photo_id uuid references app.photos (id) on delete set null,
  -- Encrypted snapshot of what was reported, so evidence survives an unsend or a deleted account.
  evidence_cipher text,
  -- The stored picture that was reported. Its file outlives the message until the report expires.
  evidence_media text,
  -- When a reviewer took down the photograph or the message.
  removed_at timestamptz,
  status app.report_status not null default 'open',
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index reports_case_idx on app.reports (case_id);
create index reports_subject_idx on app.reports (subject_id);
create index reports_reporter_idx on app.reports (reporter_id, created_at desc);

create table app.case_events (
  id bigint generated always as identity primary key,
  case_id uuid not null references app.moderation_cases (id) on delete cascade,
  actor_id uuid,
  kind text not null check (kind in (
    'opened', 'note', 'assigned', 'escalated', 'alerted', 'named', 'wrote', 'replied', 'check_asked', 'check_answered',
    'removed', 'copies', 'action', 'told_authority', 'closed', 'reopened'
  )),
  body text not null default '',
  created_at timestamptz not null default now()
);
create index case_events_case_idx on app.case_events (case_id, created_at);

alter table app.verifications add foreign key (case_id) references app.moderation_cases (id) on delete set null;
create index verifications_case_idx on app.verifications (case_id) where case_id is not null;

create table app.enforcement_actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.accounts (id) on delete cascade,
  case_id uuid references app.moderation_cases (id) on delete set null,
  -- For a photograph that was taken down, so that winning an appeal can put it back.
  photo_id uuid references app.photos (id) on delete set null,
  kind app.enforcement_kind not null,
  category app.report_category not null,
  member_message text not null default '',
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index enforcement_user_idx on app.enforcement_actions (user_id, created_at desc);

-- Pictures that were taken down because somebody in them never agreed to them being here. Only a
-- fingerprint, which the picture can't be rebuilt from, so that it can't be uploaded again.
create table app.removed_pictures (
  id uuid primary key default gen_random_uuid(),
  content_hash text not null,
  perceptual_hash bit(64),
  case_id uuid references app.moderation_cases (id) on delete set null,
  -- The decision it came with, so that winning an appeal lifts the block too.
  action_id uuid references app.enforcement_actions (id) on delete set null,
  created_at timestamptz not null default now()
);
create index removed_pictures_content_idx on app.removed_pictures (content_hash);

-- What was reported to the police or the National Crime Agency. Outlives the case it came from.
create table app.authority_reports (
  id uuid primary key default gen_random_uuid(),
  case_id uuid references app.moderation_cases (id) on delete set null,
  case_reference text not null,
  authority text not null check (authority in ('nca', 'police', 'other')),
  reference text not null check (char_length(reference) between 1 and 120),
  made_by uuid not null,
  made_at timestamptz not null default now()
);
create index authority_reports_case_idx on app.authority_reports (case_id);

-- A conversation goes when either account does. When everything about one of the two has to be kept, it
-- is set aside here first, still sealed and without the other person's name. Only the server can read it.
create table app.kept_conversations (
  conversation_id uuid primary key,
  user_id uuid not null references app.accounts (id) on delete cascade,
  connected_at timestamptz not null,
  -- In order: who wrote it ("them" is the person above), when, what kind, the sealed words and the picture's file.
  messages jsonb not null,
  files text[] not null default '{}',
  kept_at timestamptz not null default now()
);
create index kept_conversations_user_idx on app.kept_conversations (user_id);

create table app.appeals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.accounts (id) on delete cascade,
  action_id uuid not null unique references app.enforcement_actions (id) on delete cascade,
  statement text not null check (char_length(statement) between 10 and 3000),
  status app.appeal_status not null default 'submitted',
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid,
  decision_note text
);
create index appeals_queue_idx on app.appeals (status, created_at);

create table app.risk_signals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.accounts (id) on delete cascade,
  kind app.signal_kind not null,
  score smallint not null check (score between 1 and 100),
  detail jsonb not null default '{}'::jsonb,
  status app.signal_status not null default 'open',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid
);
create index risk_signals_queue_idx on app.risk_signals (status, score desc, created_at desc);
create index risk_signals_user_idx on app.risk_signals (user_id);

-- Keyed hashes of identifiers belonging to banned people, so a ban survives account deletion
-- without keeping the address itself.
create table app.denied_identifiers (
  identifier_hash text primary key,
  kind text not null check (kind in ('email', 'identity')),
  created_at timestamptz not null default now(),
  expires_at timestamptz
);

grant execute on function app.staff_can(text), app.is_staff() to authenticated, escarla_staff;
grant execute on function app.write_audit(text, text, text, text, jsonb) to escarla_staff;
grant execute on function app.verify_audit_chain() to escarla_staff;
