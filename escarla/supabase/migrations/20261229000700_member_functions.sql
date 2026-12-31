-- Member-facing operations. Each one checks its own preconditions, so a mistake in the web layer
-- cannot, for example, deliver a message to someone who has blocked the sender.
--
-- Refusals use SQLSTATE ES000 with a stable, translatable message key.

create function app.refuse(p_key text, p_detail text default null) returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception '%', p_key using errcode = 'ES000', detail = coalesce(p_detail, '');
end
$$;

create function app.require_active_member() returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
declare
  me uuid := app.uid();
  current_status app.account_status;
begin
  if me is null then
    perform app.refuse('signed_out');
  end if;
  select status into current_status from app.accounts where id = me;
  if current_status is null then
    perform app.refuse('signed_out');
  elsif current_status = 'onboarding' then
    perform app.refuse('onboarding_incomplete');
  elsif current_status = 'restricted' then
    perform app.refuse('account_restricted');
  elsif current_status <> 'active' then
    perform app.refuse('account_unavailable');
  end if;
  return me;
end
$$;

-- Where an account stands follows from what is recorded about it, never from what happened last. So
-- leaving does not undo a suspension, a suspension does not cancel an erasure, and lifting one does
-- not make somebody visible again who had chosen to pause.
create function app.settle_account(p_user uuid) returns app.account_status
language plpgsql security definer
set search_path = ''
as $$
declare
  account app.accounts;
  standing app.account_status;
  until timestamptz;
  closed boolean;
  suspended boolean;
  limited boolean;
begin
  select * into account from app.accounts where id = p_user for no key update;
  if not found then return null; end if;
  select coalesce(bool_or(kind = 'ban'), false), coalesce(bool_or(kind = 'suspension'), false),
    coalesce(bool_or(kind = 'restriction'), false),
    case when bool_or(kind = 'suspension' and ends_at is null) then null else max(ends_at) filter (where kind = 'suspension') end
    into closed, suspended, limited, until
    from app.enforcement_actions
    where user_id = p_user and revoked_at is null and (ends_at is null or ends_at > now());

  standing := case
    when account.deletion_due_at is not null then 'deletion_scheduled'
    when closed then 'banned'
    when suspended then 'suspended'
    when account.onboarded_at is null then 'onboarding'
    when account.paused_at is not null then 'paused'
    when limited or account.held_since is not null then 'restricted'
    else 'active'
  end;
  update app.accounts set status = standing, suspended_until = until
    where id = p_user and (status, suspended_until) is distinct from (standing, until);
  return standing;
end
$$;

-- Realtime: Supabase's realtime.send when it exists, otherwise nothing (the embedded
-- demonstration publishes in-process after commit). Payloads carry identifiers, never content.
create function app.broadcast(p_topic text, p_event text, p_payload jsonb) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    execute 'select realtime.send($1, $2, $3, true)' using p_payload, p_event, p_topic;
  end if;
end
$$;

create function app.notify(
  p_user uuid, p_kind text, p_actor uuid default null, p_subject uuid default null,
  p_data jsonb default '{}'::jsonb
) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  -- One unread message notification per conversation, refreshed rather than stacked.
  if p_kind = 'message' then
    delete from app.notifications
    where user_id = p_user and kind = 'message' and subject_id = p_subject and read_at is null;
  end if;
  insert into app.notifications (user_id, kind, actor_id, subject_id, data)
  values (p_user, p_kind, p_actor, p_subject, coalesce(p_data, '{}'::jsonb));
  perform app.broadcast('user:' || p_user::text, 'notification', jsonb_build_object('kind', p_kind));
end
$$;

-- Onboarding -----------------------------------------------------------------------------------

create function app.missing_onboarding(p_user uuid) returns text[]
language sql stable security definer
set search_path = ''
as $$
  select array_remove(array[
    case when not exists (select 1 from app.member_private where user_id = p_user) then 'birth_date' end,
    case when not exists (
      select 1 from app.profiles where user_id = p_user and gender is not null and area_id is not null
    ) then 'profile' end,
    case when not exists (select 1 from app.profiles where user_id = p_user and cardinality(intentions) > 0)
      then 'intentions' end,
    case when not exists (select 1 from app.dating_preferences where user_id = p_user) then 'preferences' end,
    -- The latest answer counts, so a consent that has been withdrawn is a missing one.
    case when (
      select count(*) from (
        select distinct on (document) document, granted from app.consents
        where user_id = p_user and document in ('terms', 'privacy', 'community', 'sensitive_data')
        order by document, recorded_at desc, id desc
      ) latest where latest.granted
    ) < 4 then 'consents' end
  ], null)
$$;

create function app.complete_onboarding() returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.uid();
  missing text[];
  first_time boolean;
begin
  if me is null then perform app.refuse('signed_out'); end if;
  missing := app.missing_onboarding(me);
  if cardinality(missing) > 0 then
    perform app.refuse('onboarding_incomplete', array_to_string(missing, ','));
  end if;
  update app.member_private set birth_date_confirmed_at = coalesce(birth_date_confirmed_at, now())
    where user_id = me;
  update app.profiles set published_at = coalesce(published_at, now()) where user_id = me;
  select onboarded_at is null into first_time from app.accounts where id = me;
  update app.accounts set onboarded_at = coalesce(onboarded_at, now()), onboarding_step = 'done' where id = me;
  perform app.settle_account(me);
  if first_time then perform app.notify(me, 'welcome'); end if;
end
$$;

-- Discovery ------------------------------------------------------------------------------------

create function app.field_visible(p_audience jsonb, p_field text, p_connected boolean) returns boolean
language sql immutable
set search_path = ''
as $$
  select case coalesce(p_audience ->> p_field, 'everyone')
    when 'everyone' then true
    when 'connections' then p_connected
    else false
  end
$$;

create function app.area_distance_miles(p_one text, p_other text) returns integer
language sql stable security definer
set search_path = ''
as $$
  select case when p_one = p_other then 0 else round(
    3959 * 2 * asin(sqrt(least(1,
      power(sin(radians((b.latitude - a.latitude)::float8) / 2), 2)
      + cos(radians(a.latitude::float8)) * cos(radians(b.latitude::float8))
        * power(sin(radians((b.longitude - a.longitude)::float8) / 2), 2)
    )))
  )::integer end
  from app.areas a, app.areas b where a.id = p_one and b.id = p_other
$$;

-- How far away someone is, judged only from what they show. For a member who shows just a region or
-- a country it is the distance to the nearest part of it, so narrowing the search never gives away
-- the city they chose to keep to themselves.
create function app.shown_distance_miles(p_from text, p_area text, p_precision app.location_precision) returns integer
language sql stable security definer
set search_path = ''
as $$
  select case when p_precision = 'area' then app.area_distance_miles(p_from, p_area) else (
    select min(app.area_distance_miles(p_from, shown.id))
    from app.areas home
    join app.areas shown on shown.country = home.country
      and (p_precision = 'country' or shown.regions->>'en' = home.regions->>'en')
    where home.id = p_area
  ) end
$$;

-- People the caller could reasonably be introduced to: each would also want to meet the caller,
-- nobody blocked, hidden, already liked, already matched or recently passed on. Set-based so it
-- stays quick; tests/db/visibility.test.ts checks it agrees with app.can_view_profile().
create function app.discovery_candidates(p_limit integer default 240)
returns table (
  user_id uuid, public_id text, display_name text, age integer, gender app.gender,
  gender_detail text, area_id text, location_precision app.location_precision,
  distance_miles integer, headline text, occupation text, intentions text[], pace text,
  interests text[], languages text[], lifestyle jsonb, tone text, verified boolean,
  recently_active boolean, joined_at timestamptz, liked_me boolean, favourite boolean, is_demo boolean,
  photo_id uuid, photo_width integer, photo_height integer, photo_veil text, photo_alt text,
  photo_access text
)
language sql stable security definer
set search_path = ''
as $$
  with me as (
    select a.id, p.gender, p.area_id, app.age_of(a.id) as age, d.seeking, d.age_min, d.age_max,
      d.distance_miles, app.entitled(a.id, 'see_incoming_likes') as sees_likes
    from app.accounts a
    join app.profiles p on p.user_id = a.id
    join app.dating_preferences d on d.user_id = a.id
    -- Somebody whose account is limited is shown nobody new, as well as being shown to nobody.
    where a.id = app.uid() and a.status = 'active'
  )
  select c.id, p.public_id, p.display_name, ages.age, p.gender, p.gender_detail, p.area_id,
    s.location_precision,
    case when s.show_distance and s.location_precision = 'area' then dist.miles end,
    p.headline,
    case when app.field_visible(p.field_audience, 'occupation', false) then p.occupation else '' end,
    case when app.field_visible(p.field_audience, 'intentions', false) then p.intentions else '{}' end,
    p.pace,
    case when app.field_visible(p.field_audience, 'interests', false) then p.interests else '{}' end,
    case when app.field_visible(p.field_audience, 'languages', false) then p.languages else '{}' end,
    case when app.field_visible(p.field_audience, 'lifestyle', false) then p.lifestyle else '{}'::jsonb end,
    p.tone,
    true,
    s.show_recently_active and c.last_active_at > now() - interval '3 days',
    p.published_at,
    me.sees_likes and likes_me.from_user is not null,
    fav.target_id is not null,
    c.is_demo,
    ph.id, ph.width, ph.height, ph.veil_data, ph.alt_text,
    case when ph.audience = 'everyone' then 'clear' else 'veiled' end
  from me
  join app.accounts c on c.id <> me.id and c.status = 'active'
  join app.profiles p on p.user_id = c.id and p.published_at is not null
  join app.privacy_settings s on s.user_id = c.id and s.discoverable
  join app.dating_preferences d on d.user_id = c.id
  cross join lateral (select app.age_of(c.id) as age) ages
  cross join lateral (select app.shown_distance_miles(me.area_id, p.area_id, s.location_precision) as miles) dist
  left join app.likes likes_me on likes_me.from_user = c.id and likes_me.to_user = me.id
  left join app.favourites fav on fav.user_id = me.id and fav.target_id = c.id
  join lateral (
    select x.* from app.photos x
    where x.user_id = c.id and x.status = 'approved' and x.audience <> 'hidden'
    order by x.position, x.created_at limit 1
  ) ph on true
  where p.gender::text = any (me.seeking)
    and me.gender::text = any (d.seeking)
    and ages.age between me.age_min and me.age_max
    and me.age between d.age_min and d.age_max
    and (me.distance_miles is null or dist.miles <= me.distance_miles)
    and (not s.incognito or likes_me.from_user is not null)
    and app.is_verified(c.id)
    and not exists (
      select 1 from app.blocks b
      where (b.blocker_id = me.id and b.blocked_id = c.id) or (b.blocker_id = c.id and b.blocked_id = me.id)
    )
    and not exists (select 1 from app.likes l where l.from_user = me.id and l.to_user = c.id)
    and not exists (
      select 1 from app.passes x
      where x.user_id = me.id and x.target_id = c.id and x.created_at > now() - interval '30 days'
    )
    and not exists (
      select 1 from app.matches m
      where m.user_a = least(me.id, c.id) and m.user_b = greatest(me.id, c.id)
    )
  -- Activity counts only for members who show it: the order must not say what they chose to hide.
  order by greatest(p.published_at, case when s.show_recently_active then c.last_active_at end) desc
  limit least(p_limit, 500)
$$;

-- One profile as a particular viewer is allowed to see it, or null.
create function app.view_profile(p_public_id text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'user_id', p.user_id, 'public_id', p.public_id, 'display_name', p.display_name,
    'age', app.age_of(p.user_id), 'gender', p.gender, 'gender_detail', p.gender_detail,
    'pronouns', p.pronouns, 'area_id', p.area_id, 'location_precision', s.location_precision,
    'distance_miles', case when s.show_distance and s.location_precision = 'area'
      then app.area_distance_miles(mine.area_id, p.area_id) end,
    'headline', p.headline, 'introduction', p.introduction, 'pace', p.pace, 'tone', p.tone,
    'occupation', case when app.field_visible(p.field_audience, 'occupation', rel.connected) then p.occupation else '' end,
    'intentions', case when app.field_visible(p.field_audience, 'intentions', rel.connected) then to_jsonb(p.intentions) else '[]'::jsonb end,
    'interests', case when app.field_visible(p.field_audience, 'interests', rel.connected) then to_jsonb(p.interests) else '[]'::jsonb end,
    'languages', case when app.field_visible(p.field_audience, 'languages', rel.connected) then to_jsonb(p.languages) else '[]'::jsonb end,
    'lifestyle', case when app.field_visible(p.field_audience, 'lifestyle', rel.connected) then p.lifestyle else '{}'::jsonb end,
    'verified', app.is_verified(p.user_id),
    'recently_active', s.show_recently_active and a.last_active_at > now() - interval '3 days',
    'joined_at', p.published_at, 'is_demo', a.is_demo, 'is_self', rel.is_self, 'connected', rel.connected,
    'liked_by_me', exists (select 1 from app.likes l where l.from_user = rel.me and l.to_user = p.user_id),
    'likes_me', not rel.is_self and app.entitled(rel.me, 'see_incoming_likes')
      and exists (select 1 from app.likes l where l.from_user = p.user_id and l.to_user = rel.me),
    'favourite', exists (select 1 from app.favourites f where f.user_id = rel.me and f.target_id = p.user_id),
    'conversation_id', (
      select c.id from app.matches m join app.conversations c on c.match_id = m.id
      where m.user_a = least(rel.me, p.user_id) and m.user_b = greatest(rel.me, p.user_id) and m.status = 'active'
    ),
    'prompts', case when app.field_visible(p.field_audience, 'prompts', rel.connected) then coalesce((
      select jsonb_agg(jsonb_build_object('prompt', pp.prompt, 'answer', pp.answer) order by pp.position)
      from app.profile_prompts pp where pp.user_id = p.user_id
    ), '[]'::jsonb) else '[]'::jsonb end,
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id, 'width', x.width, 'height', x.height, 'veil', x.veil_data, 'alt', x.alt_text,
        'access', x.access, 'status', x.status
      ) order by x.position, x.created_at)
      from (
        select ph.*, app.photo_access(rel.me, ph.id) as access from app.photos ph where ph.user_id = p.user_id
      ) x where x.access is not null
    ), '[]'::jsonb)
  )
  from app.profiles p
  join app.accounts a on a.id = p.user_id
  join app.privacy_settings s on s.user_id = p.user_id
  cross join lateral (
    select app.uid() as me, app.uid() = p.user_id as is_self,
      app.uid() = p.user_id or app.has_match(app.uid(), p.user_id) as connected
  ) rel
  left join app.profiles mine on mine.user_id = rel.me
  where p.public_id = p_public_id and app.can_view_profile(rel.me, p.user_id)
$$;

-- Likes and matches ------------------------------------------------------------------------------

-- The interface knows people only by public id. This finds the person behind one, for someone with
-- a reason to refer to them: they can see them, were once connected to them, or have blocked them.
create function app.find_member(p_public_id text) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select p.user_id from app.profiles p
  where p.public_id = p_public_id and p.user_id <> app.uid() and (
    app.can_view_profile(app.uid(), p.user_id)
    or exists (select 1 from app.blocks b where b.blocker_id = app.uid() and b.blocked_id = p.user_id)
    or exists (
      select 1 from app.matches m
      where m.user_a = least(app.uid(), p.user_id) and m.user_b = greatest(app.uid(), p.user_id)
    )
  )
$$;

create function app.likes_left(p_user uuid) returns integer
language sql stable security definer
set search_path = ''
as $$
  select greatest(
    coalesce((app.entitlement(p_user, 'daily_likes'))::integer, 0) - (
      select count(*)::integer from app.likes where from_user = p_user and created_at > now() - interval '24 hours'
    ), 0)
$$;

-- Whatever two people do about each other at the same moment happens one after the other. Two likes make
-- exactly one connection, and nothing slips past a block.
create function app.lock_pair(p_one uuid, p_other uuid) returns void
language sql security definer
set search_path = ''
as $$ select pg_advisory_xact_lock(hashtextextended('pair:' || least(p_one, p_other)::text || greatest(p_one, p_other)::text, 0)) $$;

create function app.send_like(p_target uuid, p_note text default null)
returns table (matched boolean, conversation_id uuid)
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.require_active_member();
  v_match uuid;
  v_conversation uuid;
  v_note text := nullif(btrim(p_note), '');
begin
  -- One like at a time, so that the daily limit holds however fast somebody is.
  perform pg_advisory_xact_lock(hashtextextended('likes:' || me::text, 0));
  perform app.lock_pair(me, p_target);
  if not app.is_verified(me) then perform app.refuse('verification_required'); end if;
  if not app.can_view_profile(me, p_target) or me = p_target then perform app.refuse('member_unavailable'); end if;

  if exists (select 1 from app.likes where from_user = me and to_user = p_target) then
    return query select app.has_match(me, p_target), (
      select c.id from app.matches m join app.conversations c on c.match_id = m.id
      where m.user_a = least(me, p_target) and m.user_b = greatest(me, p_target) and m.status = 'active'
    );
    return;
  end if;

  if app.likes_left(me) <= 0 then perform app.refuse('like_limit'); end if;
  if v_note is not null and not app.entitled(me, 'like_notes') then v_note := null; end if;

  insert into app.likes (from_user, to_user, note) values (me, p_target, v_note);
  delete from app.passes where user_id = me and target_id = p_target;

  if exists (select 1 from app.likes where from_user = p_target and to_user = me) then
    -- Two people who parted and have now both chosen each other again pick up where they left off.
    insert into app.matches as m (user_a, user_b) values (least(me, p_target), greatest(me, p_target))
      on conflict (user_a, user_b) do update set status = 'active', created_at = now(), ended_at = null, ended_by = null
      returning m.id into v_match;
    insert into app.conversations as c (match_id) values (v_match)
      on conflict (match_id) do update set match_id = excluded.match_id returning c.id into v_conversation;
    insert into app.conversation_members as cm (conversation_id, user_id)
      values (v_conversation, me), (v_conversation, p_target)
      on conflict on constraint conversation_members_pkey do update set archived_at = null, opened_at = null;
    -- "Somebody likes you" has been answered, so the news of the match takes its place.
    delete from app.notifications n using app.likes l
      where l.from_user = p_target and l.to_user = me and n.user_id = me and n.kind = 'like' and n.created_at = l.created_at;
    perform app.notify(p_target, 'match', me, v_conversation);
    perform app.notify(me, 'match', p_target, v_conversation);
    return query select true, v_conversation;
  else
    perform app.notify(p_target, 'like', case when app.entitled(p_target, 'see_incoming_likes') then me end);
    return query select false, null::uuid;
  end if;
end
$$;

-- A notice about a like goes when the like does, so nobody is ever told about, or sold, one that no
-- longer exists. It may not name anyone, but the two were written at the same instant.
create function app.forget_like_notice() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from app.notifications where user_id = old.to_user and kind = 'like' and created_at = old.created_at;
  return null;
end
$$;
create trigger likes_forget_notice after delete on app.likes
  for each row execute function app.forget_like_notice();

create function app.withdraw_like(p_target uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare me uuid := app.uid();
begin
  perform app.lock_pair(me, p_target);
  if app.has_match(me, p_target) then perform app.refuse('already_matched'); end if;
  delete from app.likes where from_user = me and to_user = p_target;
end
$$;

create function app.pass_member(p_target uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare me uuid := app.uid();
begin
  if me is null or me = p_target then perform app.refuse('member_unavailable'); end if;
  insert into app.passes (user_id, target_id) values (me, p_target)
    on conflict (user_id, target_id) do update set created_at = now();
end
$$;

-- Who has liked the caller. Everyone learns how many; seeing who is a membership feature.
create function app.incoming_likes()
returns table (user_id uuid, public_id text, display_name text, age integer, note text,
  liked_at timestamptz, photo_id uuid, photo_veil text, photo_alt text, photo_access text, revealed boolean)
language sql stable security definer
set search_path = ''
as $$
  with me as (select app.uid() as id, app.entitled(app.uid(), 'see_incoming_likes') as reveals)
  select
    case when me.reveals then l.from_user end,
    case when me.reveals then p.public_id end,
    case when me.reveals then p.display_name end,
    case when me.reveals then app.age_of(l.from_user) end,
    case when me.reveals then l.note end,
    l.created_at,
    case when me.reveals then ph.id end,
    ph.veil_data,
    case when me.reveals then ph.alt_text end,
    case when me.reveals and ph.audience = 'everyone' then 'clear' else 'veiled' end,
    me.reveals
  from me
  join app.likes l on l.to_user = me.id
  join app.profiles p on p.user_id = l.from_user
  join app.accounts a on a.id = l.from_user and a.status = 'active'
  left join lateral (
    select x.id, x.veil_data, x.alt_text, x.audience from app.photos x
    where x.user_id = l.from_user and x.status = 'approved' and x.audience <> 'hidden'
    order by x.position, x.created_at limit 1
  ) ph on true
  where not app.is_blocked(me.id, l.from_user)
    and not exists (
      select 1 from app.matches m
      where m.user_a = least(me.id, l.from_user) and m.user_b = greatest(me.id, l.from_user)
    )
    and not exists (select 1 from app.passes x where x.user_id = me.id and x.target_id = l.from_user)
  order by l.created_at desc
$$;

create function app.end_match(p_other uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare me uuid := app.uid();
begin
  perform app.lock_pair(me, p_other);
  update app.matches set status = 'ended', ended_at = now(), ended_by = me
  where user_a = least(me, p_other) and user_b = greatest(me, p_other) and status = 'active';
  delete from app.likes where (from_user = me and to_user = p_other) or (from_user = p_other and to_user = me);
  delete from app.private_notes where (user_id = me and target_id = p_other) or (user_id = p_other and target_id = me);
  delete from app.notifications where kind in ('match', 'message', 'like')
    and ((user_id = me and actor_id = p_other) or (user_id = p_other and actor_id = me));
  perform app.broadcast('user:' || p_other::text, 'connection', '{"changed":true}'::jsonb);
end
$$;

create function app.block_member(p_target uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare me uuid := app.uid();
begin
  if me is null then perform app.refuse('signed_out'); end if;
  if me = p_target then perform app.refuse('member_unavailable'); end if;
  insert into app.blocks (blocker_id, blocked_id) values (me, p_target) on conflict do nothing;
  perform app.end_match(p_target);
  delete from app.favourites where (user_id = me and target_id = p_target) or (user_id = p_target and target_id = me);
end
$$;

create function app.unblock_member(p_target uuid) returns void
language sql security definer
set search_path = ''
as $$ delete from app.blocks where blocker_id = app.uid() and blocked_id = p_target $$;

-- Messages ---------------------------------------------------------------------------------------

-- What other people's browsers may know somebody by.
create function app.public_id_of(p_user uuid) returns text
language sql stable security definer
set search_path = ''
as $$ select public_id from app.profiles where user_id = p_user $$;

create function app.other_member(p_conversation uuid) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select user_id from app.conversation_members
  where conversation_id = p_conversation and user_id <> app.uid()
    and app.in_conversation(app.uid(), p_conversation)
$$;

create function app.send_message(
  p_conversation uuid, p_client uuid, p_kind app.message_kind, p_body_cipher text,
  p_state app.message_state default 'delivered', p_caution text default null,
  p_attachment jsonb default null, p_digest text default null
) returns table (message_id uuid, recipient_id uuid, state app.message_state, created_at timestamptz)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := app.require_active_member();
  other uuid := app.other_member(p_conversation);
  existing app.messages;
  saved app.messages;
  run_length integer;
begin
  perform app.lock_pair(me, other);
  if other is null or not app.has_match(me, other) or app.is_blocked(me, other) then
    perform app.refuse('conversation_closed');
  end if;
  if not exists (select 1 from app.accounts where id = other and status in ('active', 'restricted')) then
    perform app.refuse('member_unavailable');
  end if;
  if not app.is_verified(me) then perform app.refuse('verification_required'); end if;

  -- A repeated send from the same device returns the first result.
  select * into existing from app.messages m
    where m.conversation_id = p_conversation and m.sender_id = me and m.client_id = p_client;
  if found then
    -- A picture that arrives again has been stored again. Only the first file belongs to anything.
    insert into app.media_deletions (storage_key) select p_attachment ->> 'storage_key' where p_attachment is not null on conflict do nothing;
    return query select existing.id, other, existing.state, existing.created_at;
    return;
  end if;

  if (select count(*) from app.messages m where m.sender_id = me and m.created_at > now() - interval '1 minute') >= 20
     or (select count(*) from app.messages m where m.sender_id = me and m.created_at > now() - interval '1 day') >= 600 then
    perform app.refuse('too_many_messages');
  end if;

  -- Until the other person has replied at least once, five messages is enough to say hello.
  if not exists (select 1 from app.messages m where m.conversation_id = p_conversation and m.sender_id = other) then
    select count(*) into run_length from app.messages m where m.conversation_id = p_conversation and m.sender_id = me;
    if run_length >= 5 then perform app.refuse('awaiting_reply'); end if;
    if p_kind = 'image' then perform app.refuse('images_after_reply'); end if;
  end if;

  insert into app.messages (conversation_id, sender_id, client_id, kind, body_cipher, body_digest, state, caution)
  values (p_conversation, me, p_client, p_kind, p_body_cipher, p_digest, p_state, p_caution)
  returning * into saved;

  if p_attachment is not null then
    insert into app.message_attachments (message_id, storage_key, width, height, veil_data, content_hash, perceptual_hash, view_once)
    values (saved.id, p_attachment ->> 'storage_key', (p_attachment ->> 'width')::integer,
      (p_attachment ->> 'height')::integer, coalesce(p_attachment ->> 'veil_data', ''),
      p_attachment ->> 'content_hash', (p_attachment ->> 'perceptual_hash')::bit(64),
      coalesce((p_attachment ->> 'view_once')::boolean, false));
  end if;

  update app.conversation_members set last_read_at = saved.created_at
    where conversation_id = p_conversation and user_id = me;

  if saved.state = 'delivered' then
    update app.conversations set last_message_at = saved.created_at where id = p_conversation;
    update app.conversation_members set archived_at = null where conversation_id = p_conversation;
    perform app.notify(other, 'message', me, p_conversation);
    perform app.broadcast('conversation:' || p_conversation::text, 'message', jsonb_build_object('id', saved.id));
  end if;
  return query select saved.id, other, saved.state, saved.created_at;
end
$$;

create function app.mark_read(p_conversation uuid) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.uid();
  shares boolean;
begin
  if not app.conversation_open(me, p_conversation) then return false; end if;
  update app.conversation_members set last_read_at = clock_timestamp(), opened_at = coalesce(opened_at, now())
    where conversation_id = p_conversation and user_id = me;
  update app.notifications set read_at = now()
    where user_id = me and subject_id = p_conversation and kind in ('message', 'match') and read_at is null;
  select read_receipts into shares from app.privacy_settings where user_id = me;
  if shares then
    perform app.broadcast('conversation:' || p_conversation::text, 'read', jsonb_build_object('by', app.public_id_of(me)));
  end if;
  return coalesce(shares, false);
end
$$;

create function app.signal_typing(p_conversation uuid) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.uid();
begin
  if not app.conversation_open(me, p_conversation)
     or not exists (select 1 from app.privacy_settings where user_id = me and typing_indicators) then
    return false;
  end if;
  perform app.broadcast('conversation:' || p_conversation::text, 'typing', jsonb_build_object('by', app.public_id_of(me)));
  return true;
end
$$;

-- When the other person last read, but only if both people share read receipts.
create function app.other_read_at(p_conversation uuid) returns timestamptz
language sql stable security definer
set search_path = ''
as $$
  select cm.last_read_at
  from app.conversation_members cm
  join app.privacy_settings theirs on theirs.user_id = cm.user_id and theirs.read_receipts
  join app.privacy_settings mine on mine.user_id = app.uid() and mine.read_receipts
  where cm.conversation_id = p_conversation and cm.user_id = app.other_member(p_conversation)
$$;

create function app.reveal_attachment(p_message uuid) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.uid();
  item record;
begin
  select a.view_once, a.revealed_at, m.sender_id, m.conversation_id, m.state into item
  from app.message_attachments a join app.messages m on m.id = a.message_id where a.message_id = p_message;
  if not found or not app.conversation_open(me, item.conversation_id) or item.state <> 'delivered' then return false; end if;
  if item.sender_id = me then return true; end if;
  if item.view_once and item.revealed_at is not null and item.revealed_at < now() - interval '30 seconds' then
    return false;
  end if;
  update app.message_attachments set revealed_at = coalesce(revealed_at, now()),
    expires_at = case when view_once then coalesce(expires_at, now() + interval '30 seconds') else expires_at end
    where message_id = p_message;
  -- Whoever sent it sees that it has been opened.
  if item.revealed_at is null then
    perform app.broadcast('conversation:' || item.conversation_id::text, 'message', jsonb_build_object('id', p_message));
  end if;
  return true;
end
$$;

-- Reporting --------------------------------------------------------------------------------------

-- The public reporting page (content/legal/*/reporting.md) makes the same promise in words.
create function app.report_priority(p_category app.report_category) returns app.priority
language sql immutable
set search_path = ''
as $$
  select case
    when p_category in ('underage', 'immediate_danger', 'coercion_or_trafficking') then 'emergency'::app.priority
    when p_category in ('intimate_image_abuse', 'soliciting_payment', 'scam_or_fraud', 'unwanted_images', 'harassment', 'hate')
      then 'urgent'::app.priority
    else 'routine'::app.priority
  end
$$;

create function app.report_deadline(p_priority app.priority) returns interval
language sql stable security definer
set search_path = ''
as $$
  select make_interval(hours => coalesce(
    ((app.setting('report_response_hours')) ->> p_priority::text)::integer,
    case p_priority when 'emergency' then 1 when 'urgent' then 12 else 48 end
  ))
$$;

-- By law an intimate picture is gone within 48 hours of a report by the person in it.
create function app.removal_deadline() returns timestamptz
language sql stable security definer
set search_path = ''
as $$ select now() + make_interval(hours => (app.setting('removal_hours') ->> 'down')::integer) $$;

-- When something in a case still has to come down, by when.
create function app.removal_due(p_case app.moderation_cases) returns timestamptz
language sql stable security definer
set search_path = ''
as $$
  select p_case.remove_by where p_case.status <> 'closed'
    and exists (select 1 from app.reports r where r.case_id = p_case.id and r.removed_at is null)
$$;

-- Nothing about somebody is deleted while an emergency about them is open, nor for as long as the law
-- says after they were reported to the authorities.
create function app.on_hold(p_user uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from app.moderation_cases c
    where c.subject_id = p_user and ((c.status <> 'closed' and c.priority = 'emergency') or c.keep_until > now())
  )
$$;

create function app.submit_report(
  p_subject uuid, p_category app.report_category, p_details text, p_source text,
  p_message uuid default null, p_photo uuid default null, p_evidence_cipher text default null,
  p_block boolean default false, p_pictured text default null
) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.uid();
  v_priority app.priority := app.report_priority(p_category);
  v_pictured text := case when p_category = 'intimate_image_abuse' then p_pictured end;
  v_case app.moderation_cases;
  v_report uuid;
begin
  if me is null then perform app.refuse('signed_out'); end if;
  if me = p_subject then perform app.refuse('member_unavailable'); end if;

  -- Whatever changes what is recorded about a member takes hold of their account first. Two such things
  -- then happen one after the other, and reports that arrive together find each other's case.
  perform 1 from app.accounts where id = p_subject for no key update;

  -- Whatever is attached has to be theirs, and something the reporter could have seen.
  if p_message is not null and not exists (
    select 1 from app.messages x
    where x.id = p_message and x.sender_id = p_subject and app.in_conversation(me, x.conversation_id)
  ) then perform app.refuse('not_found'); end if;
  if p_photo is not null and not exists (
    select 1 from app.photos x where x.id = p_photo and x.user_id = p_subject
  ) then perform app.refuse('not_found'); end if;

  -- Reports about one person gather in one open case, so a pattern is visible at a glance. A request to
  -- take down an intimate picture has its own, with the person who asks: it has a deadline of its own, and
  -- the answer to it is one they can question.
  select * into v_case from app.moderation_cases c
    where c.subject_id = p_subject and c.status <> 'closed' and (c.remove_by is not null) = (v_pictured is not null)
      and (v_pictured is null or exists (select 1 from app.reports r where r.case_id = c.id and r.reporter_id = me))
    order by c.opened_at desc limit 1 for no key update;
  if not found then
    insert into app.moderation_cases (subject_id, category, priority, due_at, remove_by)
    values (p_subject, p_category, v_priority, now() + app.report_deadline(v_priority), case when v_pictured is not null then app.removal_deadline() end)
    returning * into v_case;
    insert into app.case_events (case_id, kind, body) values (v_case.id, 'opened', p_category::text);
  elsif v_pictured is not null then
    update app.moderation_cases set remove_by = coalesce(app.removal_due(v_case), app.removal_deadline()) where id = v_case.id;
  elsif v_priority > v_case.priority then
    update app.moderation_cases set priority = v_priority, category = p_category,
      due_at = least(due_at, now() + app.report_deadline(v_priority)) where id = v_case.id;
    insert into app.case_events (case_id, kind, body) values (v_case.id, 'escalated', p_category::text);
  end if;

  insert into app.reports (
    case_id, reporter_id, subject_id, category, details, pictured, source, message_id, photo_id, evidence_cipher, evidence_media
  )
  values (
    v_case.id, me, p_subject, p_category, coalesce(p_details, ''), v_pictured, p_source, p_message, p_photo, p_evidence_cipher,
    coalesce(
      (select a.storage_key from app.message_attachments a where a.message_id = p_message),
      (select x.storage_key from app.photos x where x.id = p_photo)
    )
  )
  returning id into v_report;

  -- Safety first for the gravest categories: out of discovery until a person has looked. An account
  -- nobody has checked, with no connection to this person, raises the case but cannot do that.
  if v_priority = 'emergency' and (app.is_verified(me) or app.has_match(me, p_subject)) then
    update app.accounts set held_since = coalesce(held_since, now()) where id = p_subject;
    perform app.settle_account(p_subject);
  end if;

  perform app.write_audit('report.submitted', 'case', v_case.id::text, null, jsonb_build_object('category', p_category));
  if p_block then perform app.block_member(p_subject); end if;
  return v_case.reference;
end
$$;

-- Gone at once, unless somebody has reported it or its owner. Then it disappears for everyone but the reviewer.
create function app.remove_photo(p_photo uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare me uuid := app.uid();
begin
  if app.on_hold(me) or exists (select 1 from app.reports where photo_id = p_photo and status in ('open', 'in_review')) then
    update app.photos set removed_at = now(), status = 'rejected', audience = 'hidden', position = 999
      where id = p_photo and user_id = me and removed_at is null;
  else
    delete from app.photos where id = p_photo and user_id = me;
  end if;
  if not found then perform app.refuse('not_found'); end if;
end
$$;

create function app.submit_appeal(p_action uuid, p_statement text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare me uuid := app.uid();
begin
  if not exists (
    select 1 from app.enforcement_actions
    where id = p_action and user_id = me and revoked_at is null and kind <> 'reinstatement'
  ) then
    perform app.refuse('not_found');
  end if;
  insert into app.appeals (user_id, action_id, statement) values (me, p_action, p_statement);
  perform app.write_audit('appeal.submitted', 'enforcement', p_action::text);
exception when unique_violation then
  perform app.refuse('appeal_exists');
end
$$;

-- What the member app reads ----------------------------------------------------------------------

-- Everything the application needs to know about the signed-in person, in one round trip.
create function app.viewer() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', a.status, 'onboarding_step', a.onboarding_step, 'locale', a.locale, 'currency', a.currency,
    'country', a.country, 'is_demo', a.is_demo, 'suspended_until', a.suspended_until,
    'deletion_due_at', a.deletion_due_at, 'onboarded_at', a.onboarded_at,
    'display_name', p.display_name, 'public_id', p.public_id, 'verified', app.is_verified(a.id),
    'plan', pl.slug, 'entitlements', pl.entitlements,
    'photo', (
      select jsonb_build_object('id', x.id, 'veil', x.veil_data) from app.photos x
      where x.user_id = a.id and x.status <> 'rejected' order by x.position, x.created_at limit 1
    ),
    'staff', (
      select jsonb_build_object('role', s.role, 'name', s.display_name, 'permissions', (
        select coalesce(jsonb_agg(rp.permission order by rp.permission), '[]'::jsonb)
        from app.role_permissions rp where rp.role = s.role
      )) from app.staff s where s.user_id = a.id and s.active
    ),
    'unread_notifications', (
      select count(*) from app.notifications n where n.user_id = a.id and n.read_at is null and n.kind <> 'message'
    ),
    'unread_conversations', (
      select count(*) from app.conversation_members cm
      join app.conversations c on c.id = cm.conversation_id
      join app.matches m on m.id = c.match_id and m.status = 'active'
      where cm.user_id = a.id and cm.archived_at is null and exists (
        select 1 from app.messages x where x.conversation_id = c.id and x.state = 'delivered'
          and x.sender_id is distinct from a.id and x.created_at > cm.last_read_at
      )
    )
  )
  from app.accounts a
  left join app.profiles p on p.user_id = a.id
  join app.plans pl on pl.slug = app.plan_of(a.id)
  where a.id = app.uid()
$$;

-- Noted at most every few minutes; a day is the finest detail ever kept.
create function app.touch_activity() returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update app.accounts set last_active_at = now()
    where id = app.uid() and last_active_at < now() - interval '5 minutes';
  insert into app.active_days (user_id)
    select id from app.accounts where id = app.uid() and status in ('active', 'restricted')
    on conflict do nothing;
end
$$;

-- Another member in miniature, as the caller may see them. Null once they are out of view.
create function app.member_card(p_user uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'user_id', p.user_id, 'public_id', p.public_id, 'display_name', p.display_name,
    'age', app.age_of(p.user_id), 'area_id', p.area_id, 'location_precision', s.location_precision,
    'headline', p.headline, 'verified', app.is_verified(p.user_id), 'is_demo', a.is_demo,
    'recently_active', s.show_recently_active and a.last_active_at > now() - interval '3 days',
    'photo', (
      select jsonb_build_object('id', x.id, 'veil', x.veil_data, 'alt', x.alt_text, 'access', x.access)
      from (
        select ph.id, ph.veil_data, ph.alt_text, ph.position, ph.created_at,
          app.photo_access(app.uid(), ph.id) as access
        from app.photos ph where ph.user_id = p.user_id
      ) x where x.access is not null order by x.position, x.created_at limit 1
    )
  )
  from app.profiles p
  join app.accounts a on a.id = p.user_id
  join app.privacy_settings s on s.user_id = p.user_id
  where p.user_id = p_user and app.can_view_profile(app.uid(), p.user_id)
$$;

create function app.my_connections() returns table (
  conversation_id uuid, member jsonb, matched_at timestamptz, opened_at timestamptz, archived boolean,
  unread integer, last_message_id uuid, last_kind app.message_kind, last_cipher text, last_mine boolean,
  last_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select c.id, app.member_card(other.user_id), m.created_at, mine.opened_at, mine.archived_at is not null,
    (select count(*)::integer from app.messages x where x.conversation_id = c.id and x.state = 'delivered'
      and x.sender_id is distinct from mine.user_id and x.created_at > mine.last_read_at),
    last.id, last.kind, last.body_cipher, last.sender_id = mine.user_id, last.created_at
  from app.conversation_members mine
  join app.conversations c on c.id = mine.conversation_id
  join app.matches m on m.id = c.match_id and m.status = 'active'
  join app.conversation_members other on other.conversation_id = c.id and other.user_id <> mine.user_id
  left join lateral (
    select x.id, x.kind, x.body_cipher, x.sender_id, x.created_at from app.messages x
    where x.conversation_id = c.id and (x.state = 'delivered' or x.sender_id = mine.user_id)
    order by x.created_at desc limit 1
  ) last on true
  where mine.user_id = app.uid()
  order by coalesce(last.created_at, m.created_at) desc
$$;

create function app.my_favourites() returns table (member jsonb, added_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select x.member, x.created_at from (
    select app.member_card(f.target_id) as member, f.created_at from app.favourites f where f.user_id = app.uid()
  ) x where x.member is not null order by x.created_at desc
$$;

create function app.my_sent_likes() returns table (member jsonb, liked_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select x.member, x.created_at from (
    select app.member_card(l.to_user) as member, l.created_at from app.likes l
    where l.from_user = app.uid() and not app.has_match(app.uid(), l.to_user)
  ) x where x.member is not null order by x.created_at desc
$$;

create function app.my_blocks() returns table (public_id text, display_name text, blocked_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select p.public_id, p.display_name, b.created_at
  from app.blocks b join app.profiles p on p.user_id = b.blocked_id
  where b.blocker_id = app.uid() order by b.created_at desc
$$;

create function app.my_notifications(p_limit integer default 60) returns table (
  id uuid, kind text, subject_id uuid, data jsonb, created_at timestamptz, read_at timestamptz, member jsonb
)
language sql stable security definer
set search_path = ''
as $$
  select n.id, n.kind, n.subject_id, n.data, n.created_at, n.read_at,
    case when n.actor_id is not null then app.member_card(n.actor_id) end
  from app.notifications n where n.user_id = app.uid()
  order by n.created_at desc limit least(p_limit, 200)
$$;

grant execute on function
  app.complete_onboarding(), app.discovery_candidates(integer), app.view_profile(text),
  app.likes_left(uuid), app.send_like(uuid, text),
  app.withdraw_like(uuid), app.pass_member(uuid), app.incoming_likes(), app.end_match(uuid),
  app.block_member(uuid), app.unblock_member(uuid), app.other_member(uuid),
  app.public_id_of(uuid),
  app.send_message(uuid, uuid, app.message_kind, text, app.message_state, text, jsonb, text),
  app.mark_read(uuid), app.signal_typing(uuid), app.other_read_at(uuid), app.reveal_attachment(uuid),
  app.submit_report(uuid, app.report_category, text, text, uuid, uuid, text, boolean, text),
  app.report_priority(app.report_category), -- how soon we aim to look, told to whoever reports
  app.remove_photo(uuid), app.submit_appeal(uuid, text), app.viewer(), app.touch_activity(), app.member_card(uuid), app.my_connections(),
  app.my_favourites(), app.my_sent_likes(), app.my_blocks(), app.my_notifications(integer), app.find_member(text)
to authenticated;
