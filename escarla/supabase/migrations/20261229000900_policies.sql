-- Access policies.
--
-- Three contexts, chosen by the server for the length of one transaction:
--   authenticated   a member, limited to their own rows; other people appear only through functions
--   escarla_staff   a member of staff, limited by named permission and by column
--   service_role    trusted background work (bypasses row security)
-- A table with row security enabled and no policy for a role is simply empty to it.

do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'app' loop
    execute format('alter table app.%I enable row level security', t.tablename);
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
  active or exists (select 1 from app.subscriptions s where s.price_id = plan_prices.id and s.user_id = app.uid())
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

grant select on app.matches to authenticated;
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
grant select (id, user_id, payment_id, kind, amount_minor, reason, status, created_at, due_at, decided_at, decision_note)
  on app.refund_requests to authenticated;
create policy "own refunds" on app.refund_requests for select to authenticated using (user_id = app.uid());

grant select (id, reference, user_id, topic, subject, status, created_at, updated_at, resolved_at), insert (user_id, topic, subject, priority)
  on app.support_tickets to authenticated;
grant usage on sequence app.ticket_ref_seq to authenticated;
create policy "own tickets" on app.support_tickets for select to authenticated using (user_id = app.uid());
create policy "open own ticket" on app.support_tickets for insert to authenticated with check (user_id = app.uid());

grant select (id, ticket_id, author_kind, body, created_at), insert (ticket_id, author_kind, author_id, body)
  on app.support_messages to authenticated;
create policy "own ticket messages" on app.support_messages for select to authenticated using (
  exists (select 1 from app.support_tickets t where t.id = ticket_id and t.user_id = app.uid())
);
create policy "write to own ticket" on app.support_messages for insert to authenticated with check (
  author_kind = 'member' and author_id = app.uid()
  and exists (select 1 from app.support_tickets t where t.id = ticket_id and t.user_id = app.uid())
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

grant select (id, user_id, status, provider, over_18, photo_matched, failure_code, started_at, decided_at, decided_by, expires_at)
  on app.verifications to escarla_staff;
create policy "staff read verifications" on app.verifications for select to escarla_staff using (app.staff_can('verification.read'));

grant select (id, case_id, reporter_id, subject_id, category, details, source, message_id, photo_id, status, created_at, resolved_at)
  on app.reports to escarla_staff;
create policy "staff read reports" on app.reports for select to escarla_staff using (app.staff_can('reports.read'));

grant select on app.moderation_cases, app.case_events, app.enforcement_actions, app.appeals to escarla_staff;
grant update (suggested_summary) on app.moderation_cases to escarla_staff;
create policy "staff read cases" on app.moderation_cases for select to escarla_staff using (app.staff_can('reports.read'));
create policy "staff store suggestions" on app.moderation_cases for update to escarla_staff
  using (app.staff_can('cases.manage')) with check (app.staff_can('cases.manage'));
create policy "staff read case events" on app.case_events for select to escarla_staff using (app.staff_can('reports.read'));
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
create policy "staff read tickets" on app.support_tickets for select to escarla_staff using (app.staff_can('support.read'));
create policy "staff read ticket messages" on app.support_messages for select to escarla_staff using (app.staff_can('support.read'));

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
