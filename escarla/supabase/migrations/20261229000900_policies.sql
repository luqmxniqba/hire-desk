-- Access policies.
--
-- Three contexts, chosen by the server for the length of one transaction:
--   authenticated   a member, limited to their own rows; other people appear only through functions
--   escarla_staff   a member of staff, limited by named permission and by column
--   service_role    trusted background work (bypasses row security)
-- A table with row security enabled and no policy for a role is simply empty to it.

do $$
declare
  t record;
  bypasses boolean := (select rolbypassrls from pg_roles where rolname = 'service_role');
begin
  for t in select tablename from pg_tables where schemaname = 'app' loop
    execute format('alter table app.%I enable row level security', t.tablename);
    -- On Supabase the role ignores policies. Where the host does not allow that, it needs its own.
    if not bypasses then
      execute format('create policy "background work" on app.%I to service_role using (true) with check (true)', t.tablename);
    end if;
  end loop;
end
$$;

-- Reference data anyone may read -------------------------------------------------------------------

grant select on app.areas, app.interests, app.plans, app.plan_prices to anon, authenticated, escarla_staff;
create policy "readable by all" on app.areas for select to anon, authenticated, escarla_staff using (true);
create policy "readable by all" on app.interests for select to anon, authenticated, escarla_staff using (true);
create policy "readable by all" on app.plans for select to anon, authenticated, escarla_staff using (true);
create policy "current prices are public" on app.plan_prices for select to anon using (active);
create policy "current or agreed prices" on app.plan_prices for select to authenticated using (
  active or exists (
    select 1 from app.subscriptions s
    where plan_prices.id in (s.price_id, s.next_price_id) and s.user_id = app.uid()
  )
);
create policy "staff read prices" on app.plan_prices for select to escarla_staff using (app.is_staff());

-- Members: own rows only ------------------------------------------------------------------------------

grant select on app.accounts to authenticated;
grant update (locale, currency, country, onboarding_step) on app.accounts to authenticated;
create policy "own account" on app.accounts for select to authenticated using (id = app.uid());
create policy "own account settings" on app.accounts for update to authenticated
  using (id = app.uid()) with check (id = app.uid());

grant select, insert on app.member_private to authenticated;
grant update (birth_date) on app.member_private to authenticated;
create policy "own private facts" on app.member_private for all to authenticated
  using (user_id = app.uid()) with check (user_id = app.uid());

grant select, insert on app.profiles to authenticated;
grant update (display_name, gender, gender_detail, pronouns, area_id, headline, introduction, occupation,
  intentions, pace, interests, languages, lifestyle, field_audience, tone) on app.profiles to authenticated;
create policy "own profile" on app.profiles for all to authenticated
  using (user_id = app.uid()) with check (user_id = app.uid());

grant select, insert, update, delete on app.profile_prompts to authenticated;
create policy "own prompts" on app.profile_prompts for all to authenticated
  using (user_id = app.uid()) with check (user_id = app.uid());

-- Storage keys and hashes are not readable, even by the photograph's owner.
grant select (id, user_id, position, width, height, veil_data, alt_text, audience, status, rejection_reason, created_at, removed_at)
  on app.photos to authenticated;
grant update (position, alt_text, audience) on app.photos to authenticated;
create policy "own photographs" on app.photos for select to authenticated using (user_id = app.uid() and removed_at is null);
create policy "arrange own photographs" on app.photos for update to authenticated
  using (user_id = app.uid() and removed_at is null) with check (user_id = app.uid());

grant select, insert, update on app.dating_preferences to authenticated;
create policy "own preferences" on app.dating_preferences for all to authenticated
  using (user_id = app.uid()) with check (user_id = app.uid());

grant select, insert, update on app.privacy_settings to authenticated;
create policy "own privacy" on app.privacy_settings for all to authenticated
  using (user_id = app.uid()) with check (user_id = app.uid());

grant select, insert, update on app.notification_settings to authenticated;
create policy "own notification settings" on app.notification_settings for all to authenticated
  using (user_id = app.uid()) with check (user_id = app.uid());

grant select (id, user_id, status, provider, over_18, photo_matched, failure_code, started_at, decided_at, expires_at)
  on app.verifications to authenticated;
create policy "own verification" on app.verifications for select to authenticated using (user_id = app.uid());

grant select, insert (user_id, document, version, granted) on app.consents to authenticated;
create policy "own consents" on app.consents for select to authenticated using (user_id = app.uid());
create policy "record own consent" on app.consents for insert to authenticated with check (user_id = app.uid());

grant select on app.account_activity to authenticated;
create policy "own activity" on app.account_activity for select to authenticated using (user_id = app.uid());

grant select on app.likes to authenticated;
create policy "likes sent" on app.likes for select to authenticated using (from_user = app.uid());

grant select, insert, delete on app.favourites to authenticated;
create policy "own favourites" on app.favourites for all to authenticated
  using (user_id = app.uid())
  with check (user_id = app.uid() and app.can_view_profile(app.uid(), target_id));

grant select, delete on app.passes to authenticated;
create policy "own passes" on app.passes for all to authenticated using (user_id = app.uid());

grant select, insert, update, delete on app.private_notes to authenticated;
create policy "own notes" on app.private_notes for all to authenticated
  using (user_id = app.uid())
  with check (user_id = app.uid() and app.entitled(app.uid(), 'private_notes') and app.has_match(app.uid(), target_id));

grant select on app.blocks to authenticated;
create policy "own blocks" on app.blocks for select to authenticated using (blocker_id = app.uid());

-- Not who ended it: that is for them to say.
grant select (id, user_a, user_b, status, created_at, ended_at) on app.matches to authenticated;
create policy "own matches" on app.matches for select to authenticated using (app.uid() in (user_a, user_b));

grant select on app.conversations to authenticated;
create policy "own open conversations" on app.conversations for select to authenticated using (
  app.in_conversation(app.uid(), id)
  and exists (select 1 from app.matches m where m.id = match_id and m.status = 'active')
);

grant select on app.conversation_members to authenticated;
grant update (archived_at) on app.conversation_members to authenticated;
create policy "own seat in a conversation" on app.conversation_members for select to authenticated using (user_id = app.uid());
create policy "archive own conversations" on app.conversation_members for update to authenticated
  using (user_id = app.uid()) with check (user_id = app.uid());

grant select (id, conversation_id, sender_id, client_id, kind, body_cipher, state, caution, created_at) on app.messages to authenticated;
create policy "messages in open conversations" on app.messages for select to authenticated using (
  app.in_conversation(app.uid(), conversation_id)
  and (state = 'delivered' or sender_id = app.uid())
  and exists (
    select 1 from app.conversations c join app.matches m on m.id = c.match_id
    where c.id = conversation_id and m.status = 'active'
  )
);

grant select (message_id, width, height, veil_data, view_once, revealed_at, expires_at)
  on app.message_attachments to authenticated;
create policy "attachments follow their message" on app.message_attachments for select to authenticated using (
  exists (select 1 from app.messages m where m.id = message_id)
);

grant select on app.notifications to authenticated;
grant update (read_at) on app.notifications to authenticated;
create policy "own notifications" on app.notifications for select to authenticated using (user_id = app.uid());
create policy "mark own notifications" on app.notifications for update to authenticated
  using (user_id = app.uid()) with check (user_id = app.uid());

grant select (id, reporter_id, category, source, status, created_at, resolved_at) on app.reports to authenticated;
create policy "own reports" on app.reports for select to authenticated using (reporter_id = app.uid());

grant select (id, user_id, kind, category, member_message, starts_at, ends_at, created_at, revoked_at)
  on app.enforcement_actions to authenticated;
create policy "decisions about me" on app.enforcement_actions for select to authenticated using (user_id = app.uid());

grant select (id, user_id, action_id, statement, status, created_at, decided_at, decision_note) on app.appeals to authenticated;
create policy "own appeals" on app.appeals for select to authenticated using (user_id = app.uid());

grant select on app.subscriptions, app.payments to authenticated;
create policy "own subscription" on app.subscriptions for select to authenticated using (user_id = app.uid());
create policy "own payments" on app.payments for select to authenticated using (user_id = app.uid());
-- The reduction written into their own contract, and no other offer.
grant select (id, percent_off) on app.promotions to authenticated;
create policy "own promotion" on app.promotions for select to authenticated using (
  exists (select 1 from app.subscriptions s where s.promotion_id = promotions.id and s.user_id = app.uid())
);
grant select (id, user_id, payment_id, kind, amount_minor, reason, status, created_at, due_at, decided_at, decision_note)
  on app.refund_requests to authenticated;
create policy "own refunds" on app.refund_requests for select to authenticated using (user_id = app.uid());

-- Written through open_ticket() and add_to_ticket(), which set the priority.
grant select (id, reference, user_id, topic, subject, status, created_at, updated_at, resolved_at) on app.support_tickets to authenticated;
create policy "own tickets" on app.support_tickets for select to authenticated using (user_id = app.uid());
grant select (id, ticket_id, author_kind, body, created_at) on app.support_messages to authenticated;
create policy "own ticket messages" on app.support_messages for select to authenticated using (
  exists (select 1 from app.support_tickets t where t.id = ticket_id and t.user_id = app.uid())
);

grant select, insert (user_id, kind) on app.data_requests to authenticated;
create policy "own data requests" on app.data_requests for select to authenticated using (user_id = app.uid());
create policy "make a data request" on app.data_requests for insert to authenticated with check (user_id = app.uid());

-- Staff: by permission and by column ------------------------------------------------------------------

grant select on app.accounts, app.profiles, app.active_days to escarla_staff;
create policy "staff read accounts" on app.accounts for select to escarla_staff using (app.staff_can('members.read'));
create policy "staff read profiles" on app.profiles for select to escarla_staff using (app.staff_can('members.read'));
create policy "staff read activity counts" on app.active_days for select to escarla_staff using (app.staff_can('analytics.read'));

grant select (id, user_id, position, width, height, veil_data, alt_text, audience, status, rejection_reason, created_at, removed_at, perceptual_hash)
  on app.photos to escarla_staff;
create policy "staff read photographs" on app.photos for select to escarla_staff using (app.staff_can('members.read'));

grant select (id, user_id, status, provider, over_18, photo_matched, failure_code, started_at, decided_at, decided_by, expires_at, asked_by, case_id)
  on app.verifications to escarla_staff;
create policy "staff read verifications" on app.verifications for select to escarla_staff using (app.staff_can('verification.read'));

grant select (id, case_id, reporter_id, subject_id, category, details, pictured, source, message_id, photo_id, status, removed_at, created_at, resolved_at)
  on app.reports to escarla_staff;
create policy "staff read reports" on app.reports for select to escarla_staff using (app.staff_can('reports.read'));

grant select on app.moderation_cases, app.case_events, app.enforcement_actions, app.appeals to escarla_staff;
grant update (suggested_summary) on app.moderation_cases to escarla_staff;
create policy "staff read cases" on app.moderation_cases for select to escarla_staff using (app.staff_can('reports.read'));
create policy "staff store suggestions" on app.moderation_cases for update to escarla_staff
  using (app.staff_can('cases.manage')) with check (app.staff_can('cases.manage'));
create policy "staff read case events" on app.case_events for select to escarla_staff using (app.staff_can('reports.read'));
grant select on app.authority_reports to escarla_staff;
create policy "staff read reports to the authorities" on app.authority_reports for select to escarla_staff using (app.staff_can('reports.read'));
grant execute on function app.removal_due(app.moderation_cases) to escarla_staff;
create policy "staff read enforcement" on app.enforcement_actions for select to escarla_staff using (app.staff_can('reports.read'));
create policy "staff read appeals" on app.appeals for select to escarla_staff using (app.staff_can('reports.read'));

-- Held messages can be listed for review, but not their text: that takes app.read_held_message().
grant select (id, conversation_id, sender_id, kind, state, caution, created_at) on app.messages to escarla_staff;
create policy "staff list held messages" on app.messages for select to escarla_staff
  using (state = 'held' and app.staff_can('cases.manage'));

create function app.read_held_message(p_message uuid, p_reason text) returns table (conversation_id uuid, body_cipher text)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare why text := app.require_reason(p_reason);
begin
  perform app.require_permission('evidence.read');
  perform app.write_audit('message.opened', 'message', p_message::text, why);
  return query select m.conversation_id, m.body_cipher from app.messages m where m.id = p_message and m.state = 'held';
end
$$;
grant execute on function app.read_held_message(uuid, text) to escarla_staff;

grant select on app.risk_signals to escarla_staff;
create policy "staff read signals" on app.risk_signals for select to escarla_staff using (app.staff_can('risk.read'));

grant select on app.support_tickets, app.support_messages to escarla_staff;
-- What is said about a safety case is for the people who work on cases, and not for Support.
create policy "staff read tickets" on app.support_tickets for select to escarla_staff using (
  case when case_id is null then (select app.staff_can('support.read')) else (select app.staff_can('reports.read')) end
);
create policy "staff read ticket messages" on app.support_messages for select to escarla_staff using (
  exists (select 1 from app.support_tickets t where t.id = ticket_id)
);

grant select on app.subscriptions, app.payments, app.refund_requests, app.promotions to escarla_staff;
create policy "staff read subscriptions" on app.subscriptions for select to escarla_staff using (app.staff_can('billing.read'));
create policy "staff read payments" on app.payments for select to escarla_staff using (app.staff_can('billing.read'));
create policy "staff read refunds" on app.refund_requests for select to escarla_staff using (app.staff_can('billing.read'));
create policy "staff read promotions" on app.promotions for select to escarla_staff using (app.staff_can('billing.read'));

grant select on app.metrics_daily, app.metrics_monthly, app.marketing_spend to escarla_staff;
create policy "staff read daily metrics" on app.metrics_daily for select to escarla_staff using (app.staff_can('analytics.read'));
create policy "staff read monthly metrics" on app.metrics_monthly for select to escarla_staff using (app.staff_can('analytics.read'));
create policy "staff read marketing spend" on app.marketing_spend for select to escarla_staff using (app.staff_can('analytics.read'));

grant select on app.audit_log to escarla_staff;
create policy "staff read audit log" on app.audit_log for select to escarla_staff using (app.staff_can('audit.read'));

grant select on app.staff, app.role_permissions to escarla_staff;
create policy "staff read staff" on app.staff for select to escarla_staff using (app.is_staff());
create policy "staff read permissions" on app.role_permissions for select to escarla_staff using (app.is_staff());

grant select on app.retention_policies, app.retention_runs, app.settings to escarla_staff;
create policy "staff read retention" on app.retention_policies for select to escarla_staff
  using (app.staff_can('retention.manage') or app.staff_can('system.read'));
create policy "staff read retention runs" on app.retention_runs for select to escarla_staff
  using (app.staff_can('retention.manage') or app.staff_can('system.read'));
create policy "staff read settings" on app.settings for select to escarla_staff using (app.staff_can('system.read'));

grant select on app.job_runs to escarla_staff;
create policy "staff read scheduled work" on app.job_runs for select to escarla_staff using (app.staff_can('system.read'));

grant select (id, template, locale, status, attempts, created_at, sent_at) on app.email_outbox to escarla_staff;
create policy "staff read email queue" on app.email_outbox for select to escarla_staff using (app.staff_can('system.read'));

-- Paid privacy features ------------------------------------------------------------------------------

create function app.guard_privacy_settings() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.incognito and (tg_op = 'INSERT' or not old.incognito) and not app.entitled(new.user_id, 'incognito') then
    perform app.refuse('membership_required', 'incognito');
  end if;
  if new.message_retention_days is not null
     and (tg_op = 'INSERT' or new.message_retention_days is distinct from old.message_retention_days)
     and not app.entitled(new.user_id, 'message_expiry') then
    perform app.refuse('membership_required', 'message_expiry');
  end if;
  return new;
end
$$;
create trigger privacy_settings_guard before insert or update on app.privacy_settings
  for each row execute function app.guard_privacy_settings();

-- If a membership ends while someone is incognito, they are hidden, never suddenly exposed. They
-- choose when to reappear.
create function app.protect_on_downgrade() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (select 1 from app.privacy_settings where user_id = new.user_id and incognito)
     and not app.entitled(new.user_id, 'incognito') then
    update app.privacy_settings set incognito = false, discoverable = false where user_id = new.user_id;
    perform app.notify(new.user_id, 'membership', null, null, '{"hidden":true}'::jsonb);
  end if;
  return null;
end
$$;
create trigger subscriptions_protect after update on app.subscriptions
  for each row execute function app.protect_on_downgrade();

-- Photographs per plan, enforced where a race cannot get round it.
create function app.guard_photo_count() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('photos:' || new.user_id::text, 0));
  if (select count(*) from app.photos where user_id = new.user_id and removed_at is null)
     >= coalesce((app.entitlement(new.user_id, 'photo_limit'))::integer, 6) then
    perform app.refuse('photo_limit');
  end if;
  return new;
end
$$;
create trigger photos_guard_count before insert on app.photos
  for each row execute function app.guard_photo_count();

-- People this member was connected to until recently. Ending a connection must not be a way to
-- escape a report, so they can still be found here by name for as long as the messages are kept.
create function app.my_past_connections() returns table (public_id text, display_name text, ended_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select p.public_id, p.display_name, m.ended_at
  from app.matches m
  join app.profiles p on p.user_id = case when m.user_a = app.uid() then m.user_b else m.user_a end
  where app.uid() in (m.user_a, m.user_b) and m.status = 'ended'
    and m.ended_at > now() - make_interval(days => app.retention_days('ended_conversations'))
  order by m.ended_at desc
$$;

-- What became of the reports this member made. The reference and whether it is closed, never the outcome.
create function app.my_reports()
returns table (reference text, category app.report_category, closed boolean, created_at timestamptz, conversation uuid)
language sql stable security definer
set search_path = ''
as $$
  select c.reference, r.category, c.status = 'closed', r.created_at,
    (select t.id from app.support_tickets t where t.case_id = c.id and t.user_id = r.reporter_id)
  from app.reports r join app.moderation_cases c on c.id = r.case_id
  where r.reporter_id = app.uid()
  order by r.created_at desc
$$;

-- Support. Safety questions come first whoever asks them; after those, members whose plan includes
-- priority for general questions.
create function app.open_ticket(p_topic text, p_subject text, p_body text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.uid();
  ticket uuid;
begin
  if me is null then perform app.refuse('signed_out'); end if;
  insert into app.support_tickets (user_id, locale, topic, subject, priority)
  values (me, (select locale from app.accounts where id = me), p_topic, p_subject,
    case when p_topic = 'safety' or app.entitled(me, 'priority_support') then 'urgent'::app.priority else 'routine'::app.priority end)
  returning id into ticket;
  insert into app.support_messages (ticket_id, author_kind, author_id, body) values (ticket, 'member', me, p_body);
  return ticket;
end
$$;

-- Somebody writes again, as a member or, without one, from the contact form. That reopens a question that had
-- been answered. About a report that was closed it asks us to look again, so the case opens too: `closed_by`
-- stays, and that person can't be the one to look.
create function app.continue_ticket(p_ticket uuid, p_author uuid, p_body text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_case uuid;
begin
  update app.support_tickets set status = 'open', resolved_at = null
    where id = p_ticket and user_id is not distinct from p_author returning case_id into v_case;
  if not found then perform app.refuse('not_found'); end if;
  insert into app.support_messages (ticket_id, author_kind, author_id, body) values (p_ticket, 'member', p_author, p_body);
  if v_case is null then return; end if;
  insert into app.case_events (case_id, kind) values (v_case, 'replied');
  -- Whoever asked us to take down an intimate picture of them gets a second look sooner than anybody else.
  update app.moderation_cases set status = 'open', assigned_to = null, closed_at = null, outcome = null,
    due_at = now() + case when remove_by is null then app.report_deadline(priority)
      else make_interval(hours => (app.setting('removal_hours') ->> 'again')::integer) end,
    remove_by = case when remove_by is not null then app.removal_deadline() end
    where id = v_case and status = 'closed';
  if found then
    update app.reports set status = 'open', resolved_at = null where case_id = v_case;
    insert into app.case_events (case_id, kind) values (v_case, 'reopened');
  end if;
end
$$;

create function app.add_to_ticket(p_ticket uuid, p_body text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if app.uid() is null then perform app.refuse('signed_out'); end if;
  perform app.continue_ticket(p_ticket, app.uid(), p_body);
end
$$;

-- Whoever reported something can add to it, or ask us to look again.
create function app.write_about_report(p_reference text, p_subject text, p_body text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.uid();
  v_case app.moderation_cases;
  v_ticket uuid;
begin
  if me is null then perform app.refuse('signed_out'); end if;
  select c.* into v_case from app.moderation_cases c
    where c.reference = p_reference and exists (select 1 from app.reports r where r.case_id = c.id and r.reporter_id = me) for no key update;
  if not found then perform app.refuse('not_found'); end if;
  select t.id into v_ticket from app.support_tickets t where t.case_id = v_case.id and t.user_id = me;
  if v_ticket is null then
    insert into app.support_tickets (user_id, case_id, locale, topic, subject, priority)
    values (me, v_case.id, (select locale from app.accounts where id = me), 'safety', p_subject, v_case.priority) returning id into v_ticket;
  end if;
  perform app.add_to_ticket(v_ticket, p_body);
  return v_ticket;
end
$$;

grant execute on function app.my_past_connections(), app.my_reports(), app.open_ticket(text, text, text), app.add_to_ticket(uuid, text),
  app.write_about_report(text, text, text) to authenticated;
