-- Connections: likes, matches, conversations, messages and blocks.

create table app.likes (
  from_user uuid not null references app.accounts (id) on delete cascade,
  to_user uuid not null references app.accounts (id) on delete cascade,
  note text check (char_length(note) <= 240),
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  primary key (from_user, to_user),
  check (from_user <> to_user)
);
create index likes_to_idx on app.likes (to_user, created_at desc);
create index likes_from_recent_idx on app.likes (from_user, created_at desc);

-- A private shortlist. The other person is never told.
create table app.favourites (
  user_id uuid not null references app.accounts (id) on delete cascade,
  target_id uuid not null references app.accounts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, target_id),
  check (user_id <> target_id)
);

create table app.passes (
  user_id uuid not null references app.accounts (id) on delete cascade,
  target_id uuid not null references app.accounts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, target_id),
  check (user_id <> target_id)
);
create index passes_created_idx on app.passes (created_at);

create table app.private_notes (
  user_id uuid not null references app.accounts (id) on delete cascade,
  target_id uuid not null references app.accounts (id) on delete cascade,
  body_cipher text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, target_id)
);

create table app.blocks (
  blocker_id uuid not null references app.accounts (id) on delete cascade,
  blocked_id uuid not null references app.accounts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked_idx on app.blocks (blocked_id);

create table app.matches (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references app.accounts (id) on delete cascade,
  user_b uuid not null references app.accounts (id) on delete cascade,
  status app.match_status not null default 'active',
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by uuid references app.accounts (id) on delete set null,
  unique (user_a, user_b),
  check (user_a < user_b)
);
create index matches_b_idx on app.matches (user_b);

create table app.conversations (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null unique references app.matches (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz
);

create table app.conversation_members (
  conversation_id uuid not null references app.conversations (id) on delete cascade,
  user_id uuid not null references app.accounts (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  archived_at timestamptz,
  opened_at timestamptz,
  primary key (conversation_id, user_id)
);
create index conversation_members_user_idx on app.conversation_members (user_id);

create table app.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references app.conversations (id) on delete cascade,
  sender_id uuid references app.accounts (id) on delete cascade,
  -- Supplied by the sending device, so a retry on a poor connection never sends twice.
  client_id uuid not null,
  kind app.message_kind not null default 'text',
  -- AES-256-GCM, encrypted by the application before it reaches the database.
  body_cipher text,
  -- Keyed hash of a longer message's skeleton, only to notice one text sent to many people.
  body_digest text,
  state app.message_state not null default 'delivered',
  -- Set when the server recognised something worth a gentle warning to the recipient.
  caution text,
  created_at timestamptz not null default clock_timestamp(),
  unique (conversation_id, sender_id, client_id),
  check (body_cipher is null or char_length(body_cipher) <= 12000)
);
create index messages_conversation_idx on app.messages (conversation_id, created_at desc);
create index messages_sender_recent_idx on app.messages (sender_id, created_at desc);
create index messages_digest_idx on app.messages (sender_id, body_digest) where body_digest is not null;
create index messages_held_idx on app.messages (created_at) where state = 'held';

-- Images are private, always arrive veiled, and can be limited to a single viewing.
create table app.message_attachments (
  message_id uuid primary key references app.messages (id) on delete cascade,
  storage_key text not null unique,
  width integer not null,
  height integer not null,
  veil_data text not null default '',
  -- Fingerprints, so that every copy of a picture that has to come down can be found.
  content_hash text,
  perceptual_hash bit(64),
  view_once boolean not null default false,
  revealed_at timestamptz,
  expires_at timestamptz
);

create table app.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.accounts (id) on delete cascade,
  kind text not null check (kind in (
    'match', 'message', 'like', 'verification', 'membership', 'safety', 'photo', 'support', 'welcome'
  )),
  actor_id uuid references app.accounts (id) on delete cascade,
  subject_id uuid,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_user_idx on app.notifications (user_id, created_at desc);
create index notifications_unread_idx on app.notifications (user_id) where read_at is null;

-- Visibility -----------------------------------------------------------------------------------

create function app.is_blocked(p_one uuid, p_other uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from app.blocks
    where (blocker_id = p_one and blocked_id = p_other)
       or (blocker_id = p_other and blocked_id = p_one)
  )
$$;

create function app.has_match(p_one uuid, p_other uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from app.matches
    where user_a = least(p_one, p_other) and user_b = greatest(p_one, p_other) and status = 'active'
  )
$$;

-- The one rule for "may this person see that profile". Everything else defers to it.
create function app.can_view_profile(p_viewer uuid, p_owner uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_viewer = p_owner or exists (
    select 1
    from app.accounts owner
    join app.accounts viewer on viewer.id = p_viewer
    join app.profiles p on p.user_id = owner.id
    join app.privacy_settings s on s.user_id = owner.id
    where owner.id = p_owner
      and owner.status in ('active', 'restricted')
      and viewer.status in ('active', 'restricted')
      and p.published_at is not null
      and not app.is_blocked(p_viewer, p_owner)
      and (
        app.has_match(p_viewer, p_owner)
        or (
          s.discoverable
          and (
            not s.incognito
            -- Incognito: visible only to people the member has chosen to like.
            or exists (
              select 1 from app.likes l where l.from_user = p_owner and l.to_user = p_viewer
            )
          )
        )
      )
  )
$$;

-- 'clear', 'veiled' or null. Null means the photograph's existence is not acknowledged at all.
create function app.photo_access(p_viewer uuid, p_photo uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select case
    when ph.removed_at is not null then null
    when ph.user_id = p_viewer then 'clear'
    when ph.status <> 'approved' or ph.audience = 'hidden' then null
    when not app.can_view_profile(p_viewer, ph.user_id) then null
    when ph.audience = 'everyone' then 'clear'
    when app.has_match(p_viewer, ph.user_id) then 'clear'
    else 'veiled'
  end
  from app.photos ph where ph.id = p_photo
$$;

create function app.in_conversation(p_user uuid, p_conversation uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from app.conversation_members
    where conversation_id = p_conversation and user_id = p_user
  )
$$;

-- The same, while the two are still connected. Nothing passes between them afterwards.
create function app.conversation_open(p_user uuid, p_conversation uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select app.in_conversation(p_user, p_conversation) and exists (
    select 1 from app.conversations c join app.matches m on m.id = c.match_id
    where c.id = p_conversation and m.status = 'active'
  )
$$;

-- Topics are "user:<id>" and "conversation:<id>". Used by the realtime authorisation policy.
create function app.can_join_topic(p_topic text) returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  kind text := split_part(p_topic, ':', 1);
  target uuid;
begin
  begin
    target := split_part(p_topic, ':', 2)::uuid;
  exception when others then
    return false;
  end;
  if kind = 'user' then
    return target = app.uid();
  elsif kind = 'conversation' then
    return app.conversation_open(app.uid(), target);
  end if;
  return false;
end
$$;

-- Only what policies, triggers and the photograph route call as the member. The rest is used inside
-- functions that run as their owner, so nobody can ask directly who has blocked or matched with whom.
grant execute on function
  app.has_match(uuid, uuid), app.can_view_profile(uuid, uuid), app.photo_access(uuid, uuid),
  app.in_conversation(uuid, uuid), app.can_join_topic(text), app.valid_interests(text[])
to authenticated;
