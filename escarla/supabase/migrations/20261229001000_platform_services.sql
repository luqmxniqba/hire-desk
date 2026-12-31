-- Pieces that depend on where the database runs: private storage, realtime authorisation and
-- sign-in sessions. Each block applies itself only where the service it needs exists.

do $$
begin
  if to_regclass('storage.buckets') is not null then
    -- Private, with no policies for members: only the server's secret key can read or write.
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('member-media', 'member-media', false, 10485760, array['image/webp'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
  end if;

  if to_regclass('realtime.messages') is not null and to_regprocedure('realtime.topic()') is not null then
    execute 'drop policy if exists "escarla members join their own topics" on realtime.messages';
    execute $policy$
      create policy "escarla members join their own topics" on realtime.messages
      for select to authenticated
      using (app.can_join_topic((select realtime.topic())))
    $policy$;
  end if;
end
$$;

-- Sessions belong to whichever service issued them. These functions give the application one way
-- to list them, end them and confirm that one is still alive, so signing a device out takes
-- effect on its next request rather than when its token expires. Nobody stays signed in for longer
-- than 30 days, whatever the service itself would allow: src/server/auth/cookie-names.ts.
do $$
declare
  source text;
begin
  if to_regclass('auth_local.sessions') is not null then
    source := 'select id, user_id, created_at, last_seen_at, user_agent, aal from auth_local.sessions where expires_at > now()';
  elsif to_regclass('auth.sessions') is not null then
    source := 'select id, user_id, created_at, greatest(updated_at, refreshed_at at time zone ''utc'', created_at) as last_seen_at, '
      || 'user_agent, aal::text as aal from auth.sessions '
      || 'where created_at > now() - interval ''30 days'' and (not_after is null or not_after > now())';
  else
    raise exception 'No sign-in service was found: expected auth.sessions or auth_local.sessions';
  end if;

  execute format($fn$
    create function app.session_is_live(p_user uuid, p_session uuid) returns boolean
    language sql stable security definer set search_path = ''
    as $body$ select exists (select 1 from (%s) s where s.user_id = p_user and s.id = p_session) $body$
  $fn$, source);

  execute format($fn$
    create function app.my_sessions() returns table (id uuid, created_at timestamptz, last_seen_at timestamptz, user_agent text)
    language sql stable security definer set search_path = ''
    as $body$
      select s.id, s.created_at, s.last_seen_at, s.user_agent from (%s) s
      where s.user_id = app.uid() order by s.last_seen_at desc
    $body$
  $fn$, source);

  execute format($fn$
    create function app.end_session(p_session uuid) returns void
    language sql security definer set search_path = ''
    as $body$ delete from %s where id = p_session and user_id = app.uid() $body$
  $fn$, case when to_regclass('auth_local.sessions') is not null then 'auth_local.sessions' else 'auth.sessions' end);

  execute format($fn$
    create function app.end_all_sessions(p_user uuid) returns void
    language sql security definer set search_path = ''
    as $body$ delete from %s where user_id = p_user $body$
  $fn$, case when to_regclass('auth_local.sessions') is not null then 'auth_local.sessions' else 'auth.sessions' end);

  -- A session says which device and roughly where from, so it is not kept once it is over.
  execute format($fn$
    create function app.clear_ended_sessions() returns integer
    language plpgsql security definer set search_path = ''
    as $body$
    declare
      cleared integer;
    begin
      delete from %s;
      get diagnostics cleared = row_count;
      return cleared;
    end
    $body$
  $fn$, case when to_regclass('auth_local.sessions') is not null
    then 'auth_local.sessions where expires_at <= now()'
    else 'auth.sessions where created_at <= now() - interval ''30 days''' end);

  execute format($fn$
    create function app.has_second_factor(p_user uuid) returns boolean
    language sql stable security definer set search_path = ''
    as $body$ select exists (select 1 from %s) $body$
  $fn$, case when to_regclass('auth_local.sessions') is not null
    then 'auth_local.totp_factors where user_id = p_user and confirmed_at is not null'
    else 'app.accounts where id = p_user and second_factor_id is not null' end);
end
$$;

-- Where to write to somebody. The sign-in service owns the address; nothing else copies it.
create function app.account_email(p_user uuid) returns text
language sql stable security definer
set search_path = ''
as $$ select email::text from auth.users where id = p_user $$;

-- Who has an address, and whether they ever confirmed it. Being a member is private in itself, so
-- only the server may ask.
create function app.sign_in_for(p_email text) returns table (id uuid, confirmed boolean)
language sql stable security definer
set search_path = ''
as $$ select u.id, u.email_confirmed_at is not null from auth.users u where u.email = lower(btrim(p_email)) $$;

-- Closing the door PostgreSQL leaves open: from here on, a function can be executed only by the
-- roles it was explicitly granted to. Without this a member could call app.purge_account().
revoke execute on all functions in schema app from public;
grant execute on all functions in schema app to service_role;
-- Only for whoever holds the database itself. The application never makes anybody an owner.
revoke execute on function app.make_first_owner(text, text) from service_role;

grant execute on function app.my_sessions(), app.end_session(uuid) to authenticated;
-- A column default runs as whoever inserts the row.
grant execute on function app.short_id(integer) to authenticated;
