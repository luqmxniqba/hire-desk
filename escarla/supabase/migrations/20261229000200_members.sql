-- Members: the account, the private facts, the public profile and the controls over who sees what.

create table app.accounts (
  id uuid primary key references auth.users (id) on delete cascade,
  status app.account_status not null default 'onboarding',
  onboarding_step text not null default 'about',
  locale text not null default 'en' check (locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  currency char(3) not null default 'GBP',
  country char(2) not null default 'GB',
  acquisition_channel text,
  suspended_until timestamptz,
  -- status is worked out from these, and from decisions in force, by app.settle_account().
  paused_at timestamptz,
  -- Out of discovery as a precaution, from an emergency report until a person has looked at it.
  held_since timestamptz,
  -- The second factor turned on through this application, in live use. The sign-in service also takes
  -- factors from anybody holding a member's token, and those must count for nothing.
  second_factor_id uuid,
  onboarded_at timestamptz,
  last_active_at timestamptz not null default now(),
  deletion_requested_at timestamptz,
  deletion_due_at timestamptz,
  -- True only for the fictional people seeded into a demonstration. See the guard trigger below.
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index accounts_status_idx on app.accounts (status);
create index accounts_deletion_idx on app.accounts (deletion_due_at) where deletion_due_at is not null;
create trigger accounts_touch before update on app.accounts
  for each row execute function app.touch_updated_at();

-- Demonstration people can never exist in a live database, whatever the application asks for.
create function app.guard_demo_accounts() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  demo boolean := coalesce((app.setting('demonstration_mode'))::boolean, false);
begin
  if tg_op = 'INSERT' then
    new.is_demo := demo;
  elsif new.is_demo and not demo then
    raise exception 'Demonstration accounts are not permitted in this environment'
      using errcode = 'check_violation';
  end if;
  return new;
end
$$;
create trigger accounts_guard_demo before insert or update of is_demo on app.accounts
  for each row execute function app.guard_demo_accounts();

-- Facts only the member and tightly scoped system code may read.
create table app.member_private (
  user_id uuid primary key references app.accounts (id) on delete cascade,
  birth_date date not null
    check (birth_date > date '1900-01-01'),
  birth_date_confirmed_at timestamptz,
  created_at timestamptz not null default now()
);
create index member_private_birth_date_idx on app.member_private (birth_date);

-- Eighteen is enforced here as well as in the form, and a stated birth date cannot be edited
-- later to slip past the check. Corrections go through support.
create function app.guard_birth_date() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.birth_date > (current_date - interval '18 years')::date then
    raise exception 'Members must be 18 or over' using errcode = 'check_violation', hint = 'underage';
  end if;
  if tg_op = 'UPDATE' and new.birth_date is distinct from old.birth_date
     and old.birth_date_confirmed_at is not null then
    raise exception 'Date of birth is locked once confirmed' using errcode = 'check_violation';
  end if;
  return new;
end
$$;
create trigger member_private_guard before insert or update on app.member_private
  for each row execute function app.guard_birth_date();

create function app.age_of(p_user uuid) returns integer
language sql stable security definer
set search_path = ''
as $$
  select extract(year from age(current_date, birth_date))::integer
  from app.member_private where user_id = p_user
$$;

create table app.profiles (
  user_id uuid primary key references app.accounts (id) on delete cascade,
  public_id text not null unique default app.short_id(12),
  display_name text not null check (char_length(display_name) between 2 and 32),
  -- Gender and place arrive a step at a time during onboarding, and are required before publishing.
  gender app.gender,
  gender_detail text check (char_length(gender_detail) <= 40),
  pronouns text check (char_length(pronouns) <= 24),
  area_id text references app.areas (id),
  headline text not null default '' check (char_length(headline) <= 90),
  introduction text not null default '' check (char_length(introduction) <= 900),
  occupation text not null default '' check (char_length(occupation) <= 60),
  intentions text[] not null default '{}'
    check (cardinality(intentions) <= 3 and intentions <@ array[
      'lasting_partnership', 'companionship', 'shared_adventures', 'friendship_first', 'open_to_see'
    ]),
  pace text check (pace in ('unhurried', 'steady', 'spontaneous')),
  interests text[] not null default '{}'
    check (cardinality(interests) <= 12),
  languages text[] not null default '{}' check (cardinality(languages) <= 8),
  lifestyle jsonb not null default '{}'::jsonb check (jsonb_typeof(lifestyle) = 'object'),
  -- Who may see each optional field. Missing keys mean "everyone who can see the profile".
  field_audience jsonb not null default '{}'::jsonb check (jsonb_typeof(field_audience) = 'object'),
  tone text not null default 'ivory' check (tone in ('ivory', 'obsidian', 'burgundy')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_published_complete check (published_at is null or (gender is not null and area_id is not null))
);
create index profiles_area_idx on app.profiles (area_id);
create index profiles_interests_idx on app.profiles using gin (interests);
create index profiles_published_idx on app.profiles (published_at desc) where published_at is not null;
create trigger profiles_touch before update on app.profiles
  for each row execute function app.touch_updated_at();

-- A trigger rather than a CHECK: it reads another table, which constraints must not do.
create function app.validate_profile() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not app.valid_interests(new.interests) then
    raise exception 'Unknown interest' using errcode = 'check_violation';
  end if;
  return new;
end
$$;
create trigger profiles_validate before insert or update of interests on app.profiles
  for each row execute function app.validate_profile();

create table app.profile_prompts (
  user_id uuid not null references app.profiles (user_id) on delete cascade,
  prompt text not null check (prompt in (
    'a_perfect_evening', 'im_drawn_to', 'lately_learning', 'a_place_i_return_to',
    'i_make_time_for', 'ask_me_about', 'the_table_i_book', 'an_opinion_i_hold'
  )),
  answer text not null check (char_length(answer) between 2 and 280),
  position smallint not null default 0,
  primary key (user_id, prompt)
);

create table app.photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.accounts (id) on delete cascade,
  position smallint not null default 0,
  storage_key text not null unique,
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  -- A few hundred bytes: enough for a colour wash behind the veil, not enough to recognise anyone.
  veil_data text not null default '',
  alt_text text not null default '' check (char_length(alt_text) <= 160),
  audience app.audience not null default 'everyone',
  status app.photo_status not null default 'pending',
  rejection_reason text,
  content_hash text not null,
  perceptual_hash bit(64),
  created_at timestamptz not null default now(),
  -- Set when a member removes a photograph that somebody has reported: gone for everyone except
  -- the reviewer, and deleted when the report is closed.
  removed_at timestamptz
);
create index photos_user_idx on app.photos (user_id, position);
create index photos_hash_idx on app.photos (content_hash);
create index photos_pending_idx on app.photos (created_at) where status = 'pending';

create table app.dating_preferences (
  user_id uuid primary key references app.accounts (id) on delete cascade,
  -- Plain text rather than app.gender[]: drivers do not decode arrays of custom types.
  seeking text[] not null default '{}' check (
    cardinality(seeking) between 1 and 4 and seeking <@ array['woman', 'man', 'non_binary', 'self_described']
  ),
  age_min smallint not null default 25 check (age_min between 18 and 99),
  age_max smallint not null default 60 check (age_max between 18 and 99),
  -- Null means anywhere.
  distance_miles integer check (distance_miles between 5 and 1000),
  intentions text[] not null default '{}',
  languages text[] not null default '{}',
  updated_at timestamptz not null default now(),
  check (age_min <= age_max)
);
create trigger dating_preferences_touch before update on app.dating_preferences
  for each row execute function app.touch_updated_at();

create table app.privacy_settings (
  user_id uuid primary key references app.accounts (id) on delete cascade,
  discoverable boolean not null default true,
  incognito boolean not null default false,
  location_precision app.location_precision not null default 'area',
  show_distance boolean not null default false,
  show_recently_active boolean not null default false,
  read_receipts boolean not null default false,
  typing_indicators boolean not null default true,
  personalised_ranking boolean not null default true,
  writing_assistance boolean not null default true,
  -- Null keeps messages until the conversation or account is deleted.
  message_retention_days integer check (message_retention_days in (30, 90, 180, 365)),
  updated_at timestamptz not null default now()
);
create trigger privacy_settings_touch before update on app.privacy_settings
  for each row execute function app.touch_updated_at();

create table app.notification_settings (
  user_id uuid primary key references app.accounts (id) on delete cascade,
  -- Discreet by default: notifications outside the app never name a person or quote a message.
  discreet boolean not null default true,
  email_matches boolean not null default true,
  email_messages boolean not null default false,
  email_likes boolean not null default false,
  email_membership boolean not null default true,
  email_news boolean not null default false,
  updated_at timestamptz not null default now()
);
create trigger notification_settings_touch before update on app.notification_settings
  for each row execute function app.touch_updated_at();

-- Identity and age checks. The provider keeps the documents; Escarla keeps the answer.
create table app.verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.accounts (id) on delete cascade,
  status app.verification_status not null default 'started',
  -- Empty until a check has been started.
  provider text,
  provider_reference_hash text,
  over_18 boolean,
  photo_matched boolean,
  failure_code text,
  started_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid,
  expires_at timestamptz,
  -- Who on the team asked for it, and for which case (linked in the trust and safety migration).
  -- Members can't read either.
  asked_by uuid,
  case_id uuid,
  check (status = 'requested' or (provider is not null and provider_reference_hash is not null))
);
create index verifications_user_idx on app.verifications (user_id, started_at desc);
create index verifications_review_idx on app.verifications (started_at) where status = 'needs_review';

create function app.is_verified(p_user uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from app.verifications v
    where v.user_id = p_user and v.status = 'verified' and coalesce(v.over_18, false)
      and (v.expires_at is null or v.expires_at > now())
  )
$$;

-- What each person agreed to, which version, and when. Append-only.
create table app.consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references app.accounts (id) on delete cascade,
  document app.consent_document not null,
  version text not null,
  granted boolean not null,
  recorded_at timestamptz not null default now()
);
create index consents_user_idx on app.consents (user_id, document, recorded_at desc);

-- What the member sees under "account activity". Kept for a short period; see retention policies.
create table app.account_activity (
  id bigint generated always as identity primary key,
  user_id uuid not null references app.accounts (id) on delete cascade,
  kind text not null,
  device text not null default '',
  occurred_at timestamptz not null default now()
);
create index account_activity_user_idx on app.account_activity (user_id, occurred_at desc);

-- One row per member per day, for active-user counts. No page views, no trail.
create table app.active_days (
  day date not null default current_date,
  user_id uuid not null references app.accounts (id) on delete cascade,
  primary key (day, user_id)
);

create table app.recovery_codes (
  user_id uuid not null references app.accounts (id) on delete cascade,
  code_hash text not null,
  used_at timestamptz,
  primary key (user_id, code_hash)
);
