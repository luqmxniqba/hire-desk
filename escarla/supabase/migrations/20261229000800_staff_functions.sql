-- Staff-facing operations. Every function checks a named permission, writes to the audit log and
-- does one thing. Staff never query contact details, dates of birth or message content directly:
-- the escarla_staff role has no privilege to, and the functions that reveal them demand a reason.

create function app.require_permission(p_permission text) returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not app.staff_can(p_permission) then perform app.refuse('not_permitted', p_permission); end if;
  return app.uid();
end
$$;

create function app.require_reason(p_reason text) returns text
language plpgsql immutable
set search_path = ''
as $$
begin
  if char_length(btrim(coalesce(p_reason, ''))) < 8 then
    raise exception 'reason_required' using errcode = 'ES000';
  end if;
  return btrim(p_reason);
end
$$;

-- Members ----------------------------------------------------------------------------------------

create function app.reveal_contact(p_user uuid, p_reason text)
returns table (email text, birth_date date)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare why text := app.require_reason(p_reason);
begin
  perform app.require_permission('members.contact_reveal');
  perform app.write_audit('member.contact_revealed', 'member', p_user::text, why);
  return query select u.email::text, mp.birth_date
    from auth.users u left join app.member_private mp on mp.user_id = u.id where u.id = p_user;
end
$$;

create function app.staff_member_overview(p_user uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform app.require_permission('members.read');
  return (
    select jsonb_build_object(
      'id', a.id, 'status', a.status, 'is_demo', a.is_demo, 'locale', a.locale, 'country', a.country,
      'created_at', a.created_at, 'onboarded_at', a.onboarded_at, 'last_active_at', a.last_active_at,
      'suspended_until', a.suspended_until, 'deletion_due_at', a.deletion_due_at,
      'display_name', p.display_name, 'public_id', p.public_id, 'headline', p.headline,
      'introduction', p.introduction, 'occupation', p.occupation, 'area_id', p.area_id,
      'age', app.age_of(a.id), 'verified', app.is_verified(a.id), 'plan', app.plan_of(a.id),
      'likes_sent', (select count(*) from app.likes where from_user = a.id),
      'matches', (select count(*) from app.matches where a.id in (user_a, user_b)),
      'messages_sent', (select count(*) from app.messages where sender_id = a.id),
      'reports_received', (select count(*) from app.reports where subject_id = a.id),
      'reports_made', (select count(*) from app.reports where reporter_id = a.id),
      'blocked_by', (select count(*) from app.blocks where blocked_id = a.id)
    )
    from app.accounts a left join app.profiles p on p.user_id = a.id where a.id = p_user
  );
end
$$;

-- For somebody who has written in from an address: finds the account without revealing anything the
-- person asking didn't already have. Looked up means recorded.
create function app.find_account(p_email text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare found_id uuid;
begin
  perform app.require_permission('members.read');
  select a.id into found_id from auth.users u join app.accounts a on a.id = u.id where lower(u.email) = lower(btrim(p_email));
  perform app.write_audit('member.looked_up', 'member', found_id::text);
  return found_id;
end
$$;

-- Verification -----------------------------------------------------------------------------------

create function app.decide_verification(p_verification uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.require_permission('verification.decide');
  target uuid;
  asker uuid;
  v_case uuid;
begin
  update app.verifications set
    status = case when p_approve then 'verified'::app.verification_status else 'failed'::app.verification_status end,
    over_18 = p_approve, decided_at = now(), decided_by = me,
    failure_code = case when p_approve then null else 'manual_review' end,
    expires_at = case when p_approve then now() + make_interval(days => (app.setting('verification_valid_days'))::integer) end
    where id = p_verification and status = 'needs_review' returning user_id, asked_by, case_id into target, asker, v_case;
  if target is null then perform app.refuse('not_found'); end if;
  -- "Try again" has to be possible for somebody the team asked, even while their account is limited.
  if not p_approve and asker is not null then
    insert into app.verifications (user_id, status, asked_by, case_id) values (target, 'requested', asker, v_case);
  end if;
  if v_case is not null then
    insert into app.case_events (case_id, actor_id, kind, body)
    values (v_case, me, 'check_answered', case when p_approve then 'Confirmed by a person: ' else 'Declined, and they can try again: ' end || p_note);
  end if;
  perform app.write_audit(case when p_approve then 'verification.approved' else 'verification.declined' end,
    'member', target::text, p_note);
  perform app.notify(target, 'verification', null, null, jsonb_build_object('approved', p_approve));
end
$$;

-- The way to settle a doubt about somebody's age or face: they do the specialist's check, again if need be.
-- What was confirmed before stops counting now, so until there is an answer they're out of Discover and
-- can't like or write. It works while an account is limited, when they couldn't start a check themselves.
create function app.ask_for_check(p_user uuid, p_reason text, p_case uuid default null) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.require_permission('verification.decide');
  why text := app.require_reason(p_reason);
  standing app.account_status;
  item app.moderation_cases;
begin
  if p_user = me then perform app.refuse('not_permitted'); end if;
  if exists (select 1 from app.staff where user_id = p_user and active) and not app.staff_can('staff.manage') then
    perform app.refuse('not_permitted');
  end if;
  select status into standing from app.accounts where id = p_user for no key update;
  -- Nobody else could reach the page where the check starts.
  if standing is null or standing not in ('active', 'restricted', 'paused') then perform app.refuse('check_out_of_reach'); end if;
  if p_case is not null then
    select * into item from app.moderation_cases where id = p_case and subject_id = p_user and status <> 'closed';
    if item.id is null then perform app.refuse('not_found'); end if;
    perform app.require_fresh_eyes(item, me);
  end if;
  if exists (select 1 from app.verifications where user_id = p_user and status = 'needs_review') then
    perform app.refuse('check_waiting');
  end if;

  delete from app.verifications where user_id = p_user and status in ('requested', 'started');
  update app.verifications set expires_at = now()
    where user_id = p_user and status = 'verified' and (expires_at is null or expires_at > now());
  insert into app.verifications (user_id, status, asked_by, case_id) values (p_user, 'requested', me, p_case);
  if p_case is not null then
    insert into app.case_events (case_id, actor_id, kind, body) values (p_case, me, 'check_asked', why);
  end if;
  perform app.write_audit('verification.requested', 'member', p_user::text, why);
  perform app.notify(p_user, 'verification', null, null, jsonb_build_object('asked', true));
end
$$;

-- Photographs ------------------------------------------------------------------------------------

-- Two pictures count as one if they are the same file, or differ only by size, quality or a light edit.
create function app.same_picture(a_content text, a_bits bit(64), b_content text, b_bits bit(64)) returns boolean
language sql immutable
set search_path = ''
as $$ select coalesce(a_content = b_content, false) or coalesce(bit_count(a_bits # b_bits) <= 6, false) $$;

-- Declining a photograph nobody has seen yet is a review. Taking down one that was on show is a decision
-- about the member, which they can read and appeal like any other. An intimate picture that somebody in it
-- never agreed to goes from everywhere: its owner can't see it any more either, and every copy goes with it.
-- Returns what happened to whom, so that the server can tell them.
create function app.review_photo(
  p_photo uuid, p_approve boolean, p_reason text default null, p_messages jsonb default '{}'::jsonb,
  p_category app.report_category default 'other', p_case uuid default null, p_everywhere boolean default false
) returns table (owner_id uuid, conversation_id uuid, message_id uuid, decided boolean)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := app.require_permission('cases.manage');
  item record;
  v_action uuid;
begin
  select f.user_id, f.status, f.content_hash, f.perceptual_hash, a.locale into item
    from app.photos f join app.accounts a on a.id = f.user_id where f.id = p_photo for no key update of f;
  if not found then perform app.refuse('not_found'); end if;
  if item.user_id = me then perform app.refuse('not_permitted'); end if;
  update app.photos f set status = case when p_approve then 'approved'::app.photo_status else 'rejected'::app.photo_status end,
    rejection_reason = case when p_approve then null else p_reason end,
    removed_at = case when p_everywhere then coalesce(f.removed_at, now()) else f.removed_at end
    where f.id = p_photo;
  if p_approve then
    perform app.write_audit('photo.approved', 'photo', p_photo::text, p_reason);
    -- Good news needs no notification, only a page that no longer says "waiting".
    perform app.broadcast('user:' || item.user_id::text, 'notification', '{"kind":"photo"}'::jsonb);
  else
    update app.reports r set removed_at = now() where r.photo_id = p_photo and r.removed_at is null;
    if item.status = 'approved' then
      insert into app.enforcement_actions (user_id, case_id, photo_id, kind, category, member_message, created_by)
      values (item.user_id, p_case, p_photo, 'photo_removal', p_category, coalesce(p_messages ->> item.locale, p_messages ->> 'en', ''), me)
      returning id into v_action;
      perform app.write_audit('photo.taken_down', 'photo', p_photo::text, p_reason);
      perform app.notify(item.user_id, 'safety', null, v_action, '{"action":"photo_removal"}'::jsonb);
    else
      perform app.write_audit('photo.rejected', 'photo', p_photo::text, p_reason);
      perform app.notify(item.user_id, 'photo', null, p_photo, jsonb_build_object('reason', p_reason));
    end if;
  end if;
  return query select item.user_id, null::uuid, null::uuid, v_action is not null;
  if p_everywhere then
    return query select * from app.clear_copies(item.content_hash, item.perceptual_hash, p_reason, p_messages, p_case, v_action);
  end if;
end
$$;

-- Whoever received the message no longer sees it, and whoever sent it sees that it was removed.
create function app.remove_message(p_message uuid) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_conversation uuid;
begin
  update app.messages set state = 'removed' where id = p_message returning conversation_id into v_conversation;
  delete from app.message_attachments where message_id = p_message;
  update app.reports set removed_at = now() where message_id = p_message and removed_at is null;
  perform app.broadcast('conversation:' || v_conversation::text, 'message', jsonb_build_object('id', p_message));
  return v_conversation;
end
$$;

-- Takes down every copy of a picture, on profiles and in conversations, and keeps it from being uploaded again.
create function app.clear_copies(p_content text, p_bits bit(64), p_reason text, p_messages jsonb, p_case uuid, p_action uuid)
returns table (owner_id uuid, conversation_id uuid, message_id uuid, decided boolean)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  item record;
  n integer := 0;
begin
  insert into app.removed_pictures (content_hash, perceptual_hash, case_id, action_id) values (p_content, p_bits, p_case, p_action);
  for item in
    select f.id, f.status from app.photos f
    where f.removed_at is null and app.same_picture(f.content_hash, f.perceptual_hash, p_content, p_bits)
  loop
    if item.status <> 'rejected' then
      return query select * from app.review_photo(item.id, false, p_reason, p_messages, 'intimate_image_abuse', p_case);
    end if;
    update app.photos set removed_at = now() where id = item.id;
    n := n + 1;
  end loop;
  for item in
    select m.id, m.sender_id from app.message_attachments a join app.messages m on m.id = a.message_id
    where app.same_picture(a.content_hash, a.perceptual_hash, p_content, p_bits)
  loop
    return query select item.sender_id, app.remove_message(item.id), item.id, false;
    n := n + 1;
  end loop;
  if p_case is not null then
    insert into app.case_events (case_id, actor_id, kind, body) values (p_case, app.uid(), 'copies', n::text);
  end if;
end
$$;

-- For the server, when somebody uploads a picture.
create function app.picture_was_removed(p_content text, p_bits bit(64)) returns boolean
language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from app.removed_pictures r where app.same_picture(r.content_hash, r.perceptual_hash, p_content, p_bits)) $$;

-- Where the files behind some photographs are kept, for somebody who has said why they need to look.
create function app.open_photographs(p_photos uuid[], p_reason text) returns table (id uuid, storage_key text)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare why text := app.require_reason(p_reason);
begin
  perform app.require_permission('cases.manage');
  perform app.write_audit('photo.opened', 'photo', case when cardinality(p_photos) = 1 then p_photos[1]::text end, why,
    jsonb_build_object('photos', p_photos));
  return query select p.id, p.storage_key from app.photos p where p.id = any (p_photos);
end
$$;

-- Cases ------------------------------------------------------------------------------------------

-- When whoever reported something thinks we got it wrong, somebody who didn't close it looks again.
create function app.require_fresh_eyes(p_case app.moderation_cases, p_person uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_case.status <> 'closed' and p_case.closed_by = p_person then perform app.refuse('case_needs_second_person'); end if;
end
$$;

-- Returns the member whose account opened again because this case closed, so that they can be told.
-- Whether anybody who reported something in a case can still be written to.
create function app.can_be_answered(p_case uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from app.reports r where r.case_id = p_case and r.reporter_id is not null)
    or exists (select 1 from app.support_tickets t where t.case_id = p_case and t.user_id is null)
$$;

create function app.update_case(p_case uuid, p_action text, p_note text default '', p_assignee uuid default null) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.require_permission('cases.manage');
  current_case app.moderation_cases;
  reopened uuid;
begin
  -- Whoever it is about comes first, as in app.submit_report().
  perform 1 from app.accounts a join app.moderation_cases c on c.subject_id = a.id where c.id = p_case for no key update of a;
  select * into current_case from app.moderation_cases where id = p_case for no key update;
  if not found then perform app.refuse('not_found'); end if;
  if current_case.status = 'closed' and p_action not in ('note', 'reopen') then perform app.refuse('case_closed'); end if;
  if p_action = 'assign' then perform app.require_fresh_eyes(current_case, coalesce(p_assignee, me)); end if;
  if p_action = 'close' then
    perform app.require_fresh_eyes(current_case, me);
    -- Somebody senior has to have looked at every emergency.
    if current_case.priority = 'emergency' and not app.staff_can('members.suspend') then perform app.refuse('case_needs_safety_lead'); end if;
    -- If a picture somebody wants gone is to stay, they hear why first, because they can question it.
    if app.removal_due(current_case) is not null and app.can_be_answered(p_case) and not exists (
      select 1 from app.support_messages m join app.support_tickets t on t.id = m.ticket_id
      where t.case_id = p_case and m.author_kind = 'staff' and m.created_at > coalesce(
        (select max(e.created_at) from app.case_events e where e.case_id = p_case and e.kind = 'reopened'), '-infinity')
    ) then perform app.refuse('case_needs_answer'); end if;
  end if;

  if p_action = 'assign' then
    update app.moderation_cases set assigned_to = coalesce(p_assignee, me), status = 'in_review',
      first_response_at = coalesce(first_response_at, now()) where id = p_case;
    update app.reports set status = 'in_review' where case_id = p_case and status = 'open';
    insert into app.case_events (case_id, actor_id, kind, body) values (p_case, me, 'assigned', p_note);
  elsif p_action = 'note' then
    perform app.require_reason(p_note);
    insert into app.case_events (case_id, actor_id, kind, body) values (p_case, me, 'note', p_note);
  elsif p_action = 'escalate' then
    perform app.require_reason(p_note);
    update app.moderation_cases set status = 'escalated', priority = 'emergency',
      first_response_at = coalesce(first_response_at, now()),
      due_at = least(due_at, now() + app.report_deadline('emergency')) where id = p_case;
    insert into app.case_events (case_id, actor_id, kind, body) values (p_case, me, 'escalated', p_note);
  elsif p_action = 'close' then
    perform app.require_reason(p_note);
    update app.moderation_cases set status = 'closed', outcome = p_note, closed_at = now(), closed_by = me,
      first_response_at = coalesce(first_response_at, now()) where id = p_case;
    update app.reports set status = 'resolved', resolved_at = now() where case_id = p_case and status in ('open', 'in_review');
    update app.support_tickets set status = 'resolved', resolved_at = now() where case_id = p_case and status <> 'resolved';
    insert into app.case_events (case_id, actor_id, kind, body) values (p_case, me, 'closed', p_note);
    -- The automatic precaution ends with the last emergency. Anything a person decided stays.
    update app.accounts a set held_since = null where a.id = current_case.subject_id and a.held_since is not null and not exists (
      select 1 from app.moderation_cases c
      where c.subject_id = a.id and c.id <> p_case and c.status <> 'closed' and c.priority = 'emergency'
    );
    if found then
      perform app.settle_account(current_case.subject_id);
      select id into reopened from app.accounts where id = current_case.subject_id and status = 'active';
      if reopened is not null then perform app.notify(reopened, 'safety', null, null, '{"hold":"ended"}'::jsonb); end if;
    end if;
    perform app.notify(r.reporter_id, 'safety', null, p_case, '{"outcome":"reviewed"}'::jsonb)
      from (select distinct reporter_id from app.reports where case_id = p_case and reporter_id is not null) r;
  elsif p_action = 'reopen' then
    update app.moderation_cases set status = 'in_review', closed_at = null, closed_by = null, outcome = null,
      remove_by = case when remove_by is not null then app.removal_deadline() end where id = p_case;
    update app.reports set status = 'in_review', resolved_at = null where case_id = p_case;
    insert into app.case_events (case_id, actor_id, kind, body) values (p_case, me, 'reopened', p_note);
  else
    perform app.refuse('not_found');
  end if;
  perform app.write_audit('case.' || p_action, 'case', p_case::text, nullif(p_note, ''));
  return reopened;
end
$$;

-- A report from outside, or one passed on by Support, doesn't come attached to an account. This says whose
-- it turned out to be about, so that what is decided and what is already known sit together.
create function app.name_subject(p_case uuid, p_member uuid, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.require_permission('cases.manage');
  why text := app.require_reason(p_reason);
begin
  if exists (select 1 from app.reports r where r.case_id = p_case and r.reporter_id = p_member)
    or not exists (select 1 from app.accounts a where a.id = p_member) then perform app.refuse('member_unavailable'); end if;
  update app.moderation_cases set subject_id = p_member where id = p_case and subject_id is null and status <> 'closed';
  if not found then perform app.refuse('not_found'); end if;
  update app.reports set subject_id = p_member where case_id = p_case;
  insert into app.case_events (case_id, actor_id, kind, body) values (p_case, me, 'named', why);
  perform app.write_audit('case.named', 'case', p_case::text, why, jsonb_build_object('member', p_member));
end
$$;

-- Takes down the photograph or the message that was reported, so that nobody can see it again. The copy kept
-- as evidence stays until the report itself is deleted. `p_photo` is for a report that came without a picture,
-- once the reviewer has found which one it means. Returns what came down and from whom.
create function app.take_down(
  p_report uuid, p_why text, p_messages jsonb, p_reason text, p_everywhere boolean default false, p_photo uuid default null
) returns table (owner_id uuid, conversation_id uuid, message_id uuid, decided boolean)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := app.require_permission('cases.manage');
  why text := app.require_reason(p_reason);
  item app.reports;
  picture record;
  v_everywhere boolean;
begin
  -- The picture first and then the report, as when somebody reviews the picture itself.
  perform 1 from app.photos f where f.id = coalesce(p_photo, (select r.photo_id from app.reports r where r.id = p_report)) for no key update;
  if p_photo is not null then
    update app.reports r set photo_id = f.id, evidence_media = f.storage_key from app.photos f
      where r.id = p_report and num_nonnulls(r.photo_id, r.message_id) = 0 and f.id = p_photo and f.user_id = r.subject_id;
  end if;
  select * into item from app.reports r where r.id = p_report and r.removed_at is null for no key update;
  if not found or num_nonnulls(item.photo_id, item.message_id) = 0 then perform app.refuse('not_found'); end if;
  insert into app.case_events (case_id, actor_id, kind, body) values (item.case_id, me, 'removed', why);
  -- When it's the person in the picture who asks, every copy goes. The law leaves no choice.
  v_everywhere := p_everywhere or item.pictured is not null;
  if item.photo_id is not null then
    select f.status, f.content_hash, f.perceptual_hash into picture from app.photos f where f.id = item.photo_id;
    if picture.status <> 'rejected' then
      return query select * from app.review_photo(item.photo_id, false, p_why, p_messages, item.category, item.case_id, v_everywhere);
    elsif v_everywhere then
      -- Its owner took it off first, or it had already been declined. Copies may still be elsewhere.
      update app.reports r set removed_at = now() where r.photo_id = item.photo_id and r.removed_at is null;
      return query select * from app.clear_copies(picture.content_hash, picture.perceptual_hash, p_why, p_messages, item.case_id, null);
    else
      perform app.refuse('not_found');
    end if;
  else
    select a.content_hash, a.perceptual_hash into picture from app.message_attachments a where a.message_id = item.message_id;
    return query select item.subject_id, app.remove_message(item.message_id), item.message_id, false;
    if v_everywhere and picture.content_hash is not null then
      return query select * from app.clear_copies(picture.content_hash, picture.perceptual_hash, p_why, p_messages, item.case_id, null);
    end if;
  end if;
  -- Somebody who asked for a picture of them to go is told the moment it has.
  if item.pictured is not null and item.reporter_id is not null then
    perform app.notify(item.reporter_id, 'safety', null, item.case_id, '{"outcome":"removed"}'::jsonb);
  end if;
  perform app.write_audit('case.taken_down', 'case', item.case_id::text, why);
end
$$;

-- Notes what was reported to the police or the National Crime Agency. From then on everything about the person
-- is kept for as long as the law says, whatever anybody deletes in the meantime.
create function app.record_authority_report(p_case uuid, p_authority text, p_reference text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.require_permission('members.suspend');
  item app.moderation_cases;
begin
  select * into item from app.moderation_cases where id = p_case for no key update;
  if not found then perform app.refuse('not_found'); end if;
  insert into app.authority_reports (case_id, case_reference, authority, reference, made_by)
  values (p_case, item.reference, p_authority, btrim(p_reference), me);
  update app.moderation_cases set keep_until = now() + make_interval(days => app.retention_days('authority_hold')) where id = p_case;
  insert into app.case_events (case_id, actor_id, kind, body) values (p_case, me, 'told_authority', p_authority || ':' || btrim(p_reference));
  perform app.write_audit('case.told_authority', 'case', p_case::text, null, jsonb_build_object('authority', p_authority, 'reference', btrim(p_reference)));
end
$$;

-- What the safety team and somebody who reported something say to each other belongs to the case.
-- Returns the conversation, and who to tell: a member's id, or nothing when the words have to go to a
-- visitor by email.
create function app.write_to_reporter(p_report uuid, p_subject text, p_body text)
returns table (ticket_id uuid, member_id uuid)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := app.require_permission('cases.manage');
  v_case app.moderation_cases;
  v_reporter uuid;
  v_ticket uuid;
begin
  select r.reporter_id into v_reporter from app.reports r where r.id = p_report;
  select c.* into v_case from app.moderation_cases c join app.reports r on r.case_id = c.id where r.id = p_report for no key update of c;
  if not found then perform app.refuse('not_found'); end if;
  perform app.require_fresh_eyes(v_case, me);

  update app.support_tickets t set status = 'waiting_on_member', resolved_at = null, assigned_to = me,
    first_response_at = coalesce(t.first_response_at, now())
    where t.case_id = v_case.id and t.user_id is not distinct from v_reporter returning t.id into v_ticket;
  if v_ticket is null then
    -- Somebody who has left can't be written to.
    if v_reporter is null then perform app.refuse('member_unavailable'); end if;
    insert into app.support_tickets (user_id, case_id, locale, topic, subject, priority, status, assigned_to, first_response_at)
    values (v_reporter, v_case.id, (select a.locale from app.accounts a where a.id = v_reporter), 'safety', p_subject, v_case.priority,
      'waiting_on_member', me, now())
    returning id into v_ticket;
  end if;
  insert into app.support_messages (ticket_id, author_kind, author_id, body) values (v_ticket, 'staff', me, p_body);

  -- Writing is a first response, and whoever writes has the case unless somebody already did.
  update app.moderation_cases c set assigned_to = coalesce(c.assigned_to, me), first_response_at = coalesce(c.first_response_at, now()),
    status = case when c.status = 'open' then 'in_review'::app.case_status else c.status end where c.id = v_case.id;
  insert into app.case_events (case_id, actor_id, kind) values (v_case.id, me, 'wrote');
  if v_reporter is not null then perform app.notify(v_reporter, 'support', null, v_ticket); end if;
  perform app.write_audit('case.wrote', 'case', v_case.id::text);
  return query select v_ticket, v_reporter;
end
$$;

create function app.read_evidence(p_report uuid, p_reason text) returns table (sealed text, media text)
language plpgsql security definer
set search_path = ''
as $$
declare
  why text := app.require_reason(p_reason);
begin
  perform app.require_permission('evidence.read');
  perform app.write_audit('evidence.opened', 'report', p_report::text, why);
  return query select r.evidence_cipher, r.evidence_media from app.reports r where r.id = p_report;
end
$$;

create function app.enforce(
  p_user uuid, p_kind app.enforcement_kind, p_category app.report_category, p_message text,
  p_reason text, p_case uuid default null, p_days integer default null
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.require_permission(case when p_kind = 'warning' then 'cases.manage' else 'members.suspend' end);
  why text := app.require_reason(p_reason);
  ends timestamptz := case when p_days is not null then now() + make_interval(days => p_days) end;
  v_action uuid;
begin
  if p_user = me then perform app.refuse('not_permitted'); end if;
  if exists (select 1 from app.staff where user_id = p_user and active) and not app.staff_can('staff.manage') then
    perform app.refuse('not_permitted');
  end if;
  insert into app.enforcement_actions (user_id, case_id, kind, category, member_message, ends_at, created_by)
  values (p_user, p_case, p_kind, p_category, coalesce(p_message, ''), ends, me) returning id into v_action;

  if p_kind = 'reinstatement' then
    update app.enforcement_actions set revoked_at = now()
      where user_id = p_user and revoked_at is null and id <> v_action and kind in ('restriction', 'suspension', 'ban');
    update app.accounts set held_since = null where id = p_user;
  end if;
  perform app.settle_account(p_user);
  if p_case is not null then
    insert into app.case_events (case_id, actor_id, kind, body) values (p_case, me, 'action', p_kind::text || ': ' || why);
  end if;
  perform app.write_audit('member.' || p_kind::text, 'member', p_user::text, why,
    jsonb_build_object('category', p_category, 'days', p_days));
  perform app.notify(p_user, 'safety', null, v_action, jsonb_build_object('action', p_kind));
  return v_action;
end
$$;

-- Appeals are always decided by someone who did not make the original decision.
create function app.decide_appeal(p_appeal uuid, p_overturn boolean, p_note text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.require_permission('appeals.decide');
  why text := app.require_reason(p_note);
  item record;
begin
  select ap.id, ap.user_id, ap.action_id, ap.status, e.created_by, e.photo_id into item
    from app.appeals ap join app.enforcement_actions e on e.id = ap.action_id where ap.id = p_appeal for no key update of ap;
  if not found or item.status in ('upheld', 'overturned') then perform app.refuse('not_found'); end if;
  if item.created_by = me then perform app.refuse('appeal_needs_second_person'); end if;

  update app.appeals set status = case when p_overturn then 'overturned'::app.appeal_status else 'upheld'::app.appeal_status end,
    decided_at = now(), decided_by = me, decision_note = why where id = p_appeal;
  if p_overturn then
    update app.enforcement_actions set revoked_at = now() where id = item.action_id;
    -- It may be uploaded again. One that went from its owner's sight in the same moment as the decision
    -- comes back; one they have deleted since doesn't.
    delete from app.removed_pictures where action_id = item.action_id;
    update app.photos f set removed_at = null from app.enforcement_actions e
      where f.id = item.photo_id and e.id = item.action_id and f.removed_at = e.created_at;
    update app.photos set status = 'approved', rejection_reason = null where id = item.photo_id and removed_at is null;
    perform app.settle_account(item.user_id);
  end if;
  perform app.write_audit(case when p_overturn then 'appeal.overturned' else 'appeal.upheld' end, 'member', item.user_id::text, why);
  perform app.notify(item.user_id, 'safety', null, p_appeal, jsonb_build_object('appeal', case when p_overturn then 'overturned' else 'upheld' end));
end
$$;

create function app.review_signal(p_signal uuid, p_status app.signal_status, p_note text default null) returns void
language plpgsql security definer
set search_path = ''
as $$
declare me uuid := app.require_permission('risk.manage');
begin
  update app.risk_signals set status = p_status, reviewed_at = now(), reviewed_by = me where id = p_signal;
  if not found then perform app.refuse('not_found'); end if;
  perform app.write_audit('signal.' || p_status::text, 'signal', p_signal::text, p_note);
end
$$;

-- Returns who the message was for, when it was delivered to them after all.
create function app.release_message(p_message uuid, p_deliver boolean, p_reason text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  why text := app.require_reason(p_reason);
  item app.messages;
  other uuid;
begin
  perform app.require_permission('cases.manage');
  update app.messages set state = case when p_deliver then 'delivered'::app.message_state else 'removed'::app.message_state end,
    created_at = case when p_deliver then clock_timestamp() else created_at end
    where id = p_message and state = 'held' returning * into item;
  if not found then perform app.refuse('not_found'); end if;
  if p_deliver then
    select user_id into other from app.conversation_members where conversation_id = item.conversation_id and user_id <> item.sender_id;
    perform app.lock_pair(item.sender_id, other);
    if not app.conversation_open(item.sender_id, item.conversation_id) then perform app.refuse('conversation_closed'); end if;
    update app.conversations set last_message_at = item.created_at where id = item.conversation_id;
    perform app.notify(other, 'message', item.sender_id, item.conversation_id);
    perform app.broadcast('conversation:' || item.conversation_id::text, 'message', jsonb_build_object('id', item.id));
  end if;
  perform app.write_audit(case when p_deliver then 'message.released' else 'message.withheld' end, 'message', p_message::text, why);
  return other;
end
$$;

-- Support ----------------------------------------------------------------------------------------

-- Returns who to tell: a member's id, or nothing when the reply has to go to a visitor by email.
create function app.reply_to_ticket(p_ticket uuid, p_body text, p_resolve boolean default false) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.require_permission('support.reply');
  target uuid;
begin
  update app.support_tickets set
    status = case when p_resolve then 'resolved'::app.ticket_status else 'waiting_on_member'::app.ticket_status end,
    assigned_to = coalesce(assigned_to, me), first_response_at = coalesce(first_response_at, now()),
    resolved_at = case when p_resolve then now() end
    where id = p_ticket and case_id is null returning user_id into target;
  if not found then perform app.refuse('not_found'); end if;
  insert into app.support_messages (ticket_id, author_kind, author_id, body) values (p_ticket, 'staff', me, p_body);
  if target is not null then perform app.notify(target, 'support', null, p_ticket); end if;
  perform app.write_audit('support.replied', 'ticket', p_ticket::text);
  return target;
end
$$;

-- A question to Support that turns out to be about somebody's safety becomes a case, and from then on only
-- the safety team reads it. The clock started when they wrote, not when somebody here noticed.
create function app.pass_to_safety(p_ticket uuid, p_category app.report_category, p_note text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.require_permission('support.reply');
  why text := app.require_reason(p_note);
  v_priority app.priority := app.report_priority(p_category);
  v_ticket app.support_tickets;
  v_last app.support_messages;
  v_case uuid;
begin
  select * into v_ticket from app.support_tickets where id = p_ticket and case_id is null for no key update;
  if not found then perform app.refuse('not_found'); end if;
  select * into v_last from app.support_messages where ticket_id = p_ticket and author_kind = 'member' order by id desc limit 1;
  insert into app.moderation_cases (category, priority, opened_at, due_at)
  values (p_category, v_priority, v_last.created_at, v_last.created_at + app.report_deadline(v_priority)) returning id into v_case;
  insert into app.reports (case_id, reporter_id, category, details, source, created_at)
  values (v_case, v_ticket.user_id, p_category, left(v_last.body, 2000), 'support', v_last.created_at);
  insert into app.case_events (case_id, kind, body) values (v_case, 'opened', p_category::text);
  insert into app.case_events (case_id, actor_id, kind, body) values (v_case, me, 'note', why);
  update app.support_tickets set case_id = v_case, topic = 'safety', priority = v_priority, status = 'open', resolved_at = null,
    assigned_to = null where id = p_ticket;
  perform app.write_audit('support.passed_on', 'case', v_case::text, why, jsonb_build_object('category', p_category));
  return v_case;
end
$$;

-- Commercial -------------------------------------------------------------------------------------

create function app.set_price(p_plan text, p_interval app.billing_interval, p_currency char(3), p_amount integer, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.require_permission('pricing.manage');
  why text := app.require_reason(p_reason);
  previous integer;
begin
  if p_plan = 'standard' then perform app.refuse('standard_is_free'); end if;
  update app.plan_prices set active = false
    where plan_slug = p_plan and billing_interval = p_interval and currency = p_currency and active
    returning amount_minor into previous;
  insert into app.plan_prices (plan_slug, billing_interval, currency, amount_minor, created_by)
  values (p_plan, p_interval, p_currency, p_amount, me);
  perform app.write_audit('pricing.changed', 'plan', p_plan, why, jsonb_build_object(
    'interval', p_interval, 'currency', p_currency, 'from', previous, 'to', p_amount));
end
$$;

create function app.save_promotion(
  p_code text, p_percent smallint, p_periods smallint, p_plan text, p_interval app.billing_interval,
  p_ends timestamptz, p_max integer, p_active boolean
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare me uuid := app.require_permission('pricing.manage');
begin
  insert into app.promotions (code, percent_off, periods, plan_slug, billing_interval, ends_at, max_redemptions, active, created_by)
  values (upper(p_code), p_percent, p_periods, p_plan, p_interval, p_ends, p_max, p_active, me)
  on conflict (code) do update set percent_off = excluded.percent_off, periods = excluded.periods, plan_slug = excluded.plan_slug,
    billing_interval = excluded.billing_interval, ends_at = excluded.ends_at, max_redemptions = excluded.max_redemptions, active = excluded.active;
  perform app.write_audit('promotion.saved', 'promotion', upper(p_code), null, jsonb_build_object('percent', p_percent, 'active', p_active));
end
$$;

create function app.decide_refund(p_refund uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.require_permission('billing.refund');
  why text := app.require_reason(p_note);
  item app.refund_requests;
begin
  select * into item from app.refund_requests where id = p_refund and status = 'submitted' for no key update;
  if not found then perform app.refuse('not_found'); end if;
  -- A statutory cooling-off refund is an entitlement, not a favour.
  if item.kind = 'cooling_off' and not p_approve then perform app.refuse('cooling_off_is_a_right'); end if;
  update app.refund_requests set status = case when p_approve then 'approved'::app.refund_status else 'declined'::app.refund_status end,
    decided_at = now(), decided_by = me, decision_note = why where id = p_refund;
  perform app.write_audit(case when p_approve then 'refund.approved' else 'refund.declined' end, 'payment', item.payment_id::text, why,
    jsonb_build_object('amount_minor', item.amount_minor));
  perform app.notify(item.user_id, 'membership', null, p_refund, jsonb_build_object('refund', case when p_approve then 'approved' else 'declined' end));
end
$$;

-- Configuration ----------------------------------------------------------------------------------

create function app.set_retention(p_key text, p_days integer, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := app.require_permission('retention.manage');
  why text := app.require_reason(p_reason);
  previous record;
begin
  select retain_days, least_days into previous from app.retention_policies where key = p_key for no key update;
  if not found then perform app.refuse('not_found'); end if;
  if p_days < previous.least_days then perform app.refuse('retention_too_short'); end if;
  update app.retention_policies set retain_days = p_days, updated_at = now(), updated_by = me where key = p_key;
  perform app.write_audit('retention.changed', 'policy', p_key, why, jsonb_build_object('from', previous.retain_days, 'to', p_days));
end
$$;

create function app.set_staff(p_user uuid, p_role app.staff_role, p_name text, p_active boolean, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid;
  why text := app.require_reason(p_reason);
begin
  -- One change at a time, so that two owners can't remove each other at the same moment and leave nobody.
  perform pg_advisory_xact_lock(hashtext('app.staff'));
  me := app.require_permission('staff.manage');
  if p_user = me then perform app.refuse('not_permitted'); end if;
  insert into app.staff (user_id, role, display_name, active, created_by) values (p_user, p_role, p_name, p_active, me)
  on conflict (user_id) do update set role = excluded.role, display_name = excluded.display_name, active = excluded.active;
  perform app.write_audit('staff.changed', 'staff', p_user::text, why, jsonb_build_object('role', p_role, 'active', p_active));
end
$$;

-- The first owner of a new service, who then adds everybody else under Administration, Staff. Run by
-- hand, once, by whoever can reach the database itself: see docs/DEPLOYMENT.md.
create function app.make_first_owner(p_email text, p_name text) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  person uuid;
begin
  if exists (select 1 from app.staff where role = 'owner' and active) then
    raise exception 'There is already an owner. They can add staff under Administration, Staff.';
  end if;
  if length(btrim(p_name)) not between 2 and 60 then
    raise exception 'Give the name colleagues should see, between 2 and 60 characters.';
  end if;
  select a.id into person from auth.users u join app.accounts a on a.id = u.id
    where u.email = lower(btrim(p_email)) and u.email_confirmed_at is not null;
  if person is null then
    raise exception 'Nobody has registered with that address and confirmed it yet.';
  end if;
  insert into app.staff (user_id, role, display_name) values (person, 'owner', btrim(p_name))
  on conflict (user_id) do update set role = excluded.role, display_name = excluded.display_name, active = true;
  perform app.write_audit('staff.first_owner', 'staff', person::text, 'Set in the database itself', jsonb_build_object('role', 'owner'));
  return btrim(p_name) || ' is the owner. Next: sign in, open /admin and turn on two-step sign-in.';
end
$$;

grant execute on function
  app.reveal_contact(uuid, text), app.find_account(text), app.staff_member_overview(uuid), app.open_photographs(uuid[], text),
  app.decide_verification(uuid, boolean, text), app.ask_for_check(uuid, text, uuid),
  app.review_photo(uuid, boolean, text, jsonb, app.report_category, uuid, boolean), app.update_case(uuid, text, text, uuid), app.read_evidence(uuid, text),
  app.enforce(uuid, app.enforcement_kind, app.report_category, text, text, uuid, integer),
  app.decide_appeal(uuid, boolean, text), app.review_signal(uuid, app.signal_status, text),
  app.release_message(uuid, boolean, text), app.reply_to_ticket(uuid, text, boolean),
  app.name_subject(uuid, uuid, text), app.take_down(uuid, text, jsonb, text, boolean, uuid), app.record_authority_report(uuid, text, text), app.write_to_reporter(uuid, text, text), app.pass_to_safety(uuid, app.report_category, text),
  app.set_price(text, app.billing_interval, char, integer, text),
  app.save_promotion(text, smallint, smallint, text, app.billing_interval, timestamptz, integer, boolean),
  app.decide_refund(uuid, boolean, text), app.set_retention(text, integer, text),
  app.set_staff(uuid, app.staff_role, text, boolean, text)
to escarla_staff;

-- Scheduled work, run only by the server ------------------------------------------------------------

create function app.conversation_on_hold(p_conversation uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$ select coalesce(bool_or(app.on_hold(cm.user_id)), false) from app.conversation_members cm where cm.conversation_id = p_conversation $$;

create function app.is_reported(p_message uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from app.reports r where r.message_id = p_message and r.status in ('open', 'in_review')) $$;

create function app.purge_account(p_user uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into app.kept_conversations (conversation_id, user_id, connected_at, messages, files)
  select c.id, them.user_id, t.created_at,
    coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'from', case when m.sender_id = them.user_id then 'them' else 'the other person' end, 'at', m.created_at,
      'kind', m.kind, 'state', m.state, 'body_cipher', m.body_cipher, 'file', a.storage_key
    ) order by m.created_at) filter (where m.id is not null), '[]'),
    coalesce(array_agg(a.storage_key) filter (where a.storage_key is not null), '{}')
  from app.conversation_members mine
  join app.conversation_members them on them.conversation_id = mine.conversation_id and them.user_id <> mine.user_id
  join app.conversations c on c.id = mine.conversation_id
  join app.matches t on t.id = c.match_id
  left join app.messages m on m.conversation_id = c.id
  left join app.message_attachments a on a.message_id = m.id
  where mine.user_id = p_user and app.on_hold(them.user_id)
  group by c.id, them.user_id, t.created_at
  on conflict (conversation_id) do nothing;

  -- Everything personal hangs off auth.users and goes with it. What remains: closed-case records
  -- without a name, aggregate counts, and the audit entry written here.
  perform app.write_audit('account.erased', 'member', p_user::text);
  delete from auth.users where id = p_user;
end
$$;

create function app.retention_days(p_key text) returns integer
language sql stable security definer
set search_path = ''
as $$ select coalesce((select retain_days from app.retention_policies where key = p_key), 3650) $$;

-- A message from someone without an account. A report opens a safety case as well as a ticket, so
-- nobody has to join in order to be heard. Called by the server only.
create function app.receive_contact(
  p_name text, p_email_cipher text, p_locale text, p_topic text, p_subject text, p_body text,
  p_category app.report_category default null, p_pictured text default null
) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_priority app.priority := case when p_category is null then 'routine' else app.report_priority(p_category) end;
  v_pictured text := case when p_category = 'intimate_image_abuse' then p_pictured end;
  v_case uuid;
  v_ticket app.support_tickets;
begin
  if p_category is not null then
    insert into app.moderation_cases (category, priority, due_at, remove_by)
    values (p_category, v_priority, now() + app.report_deadline(v_priority), case when v_pictured is not null then app.removal_deadline() end)
    returning id into v_case;
    insert into app.reports (case_id, category, details, pictured, source) values (v_case, p_category, left(p_body, 2000), v_pictured, 'support');
    insert into app.case_events (case_id, kind, body) values (v_case, 'opened', p_category::text);
  end if;
  insert into app.support_tickets (contact_name, contact_cipher, locale, case_id, topic, subject, priority)
  values (p_name, p_email_cipher, p_locale, v_case, p_topic, p_subject, v_priority) returning * into v_ticket;
  insert into app.support_messages (ticket_id, author_kind, body) values (v_ticket.id, 'member', p_body);
  return v_ticket.reference;
end
$$;

create function app.erasure_due(p_account app.accounts) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_account.status = 'deletion_scheduled' and p_account.deletion_due_at <= now() and not app.on_hold(p_account.id)
$$;

-- Somebody who gave an address and never confirmed it, or confirmed it and never finished joining.
-- Staff accounts take no part in dating, so they never finish onboarding either. They are left alone.
create function app.registration_abandoned(p_user uuid, p_before timestamptz) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from app.accounts a where a.id = p_user) then exists (
      select 1 from app.accounts a where a.id = p_user and a.status = 'onboarding' and a.created_at < p_before
        and not exists (select 1 from app.staff s where s.user_id = a.id)
    )
    else exists (select 1 from auth.users u where u.id = p_user and u.created_at < p_before and u.email_confirmed_at is null)
  end
$$;

create function app.run_retention(p_dry_run boolean default false) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  results jsonb := '{}'::jsonb;
  n bigint;
  cutoff timestamptz;
begin
  perform set_config('app.retention_run', 'on', true);

  -- Leaving is not a way out of an emergency: that account waits until the case has been closed.
  select count(*) into n from app.accounts a where app.erasure_due(a);
  if not p_dry_run then
    perform app.purge_account(a.id) from app.accounts a where app.erasure_due(a);
  end if;
  results := results || jsonb_build_object('accounts_erased', n);

  select count(*) into n from app.kept_conversations where not app.on_hold(user_id);
  if not p_dry_run then delete from app.kept_conversations where not app.on_hold(user_id); end if;
  results := results || jsonb_build_object('kept_conversations', n);

  cutoff := now() - make_interval(days => app.retention_days('abandoned_registrations'));
  select count(*) into n from auth.users u where app.registration_abandoned(u.id, cutoff);
  if not p_dry_run then delete from auth.users u where app.registration_abandoned(u.id, cutoff); end if;
  results := results || jsonb_build_object('abandoned_registrations', n);

  -- Ended conversations stay briefly so either person can still report what happened in them.
  cutoff := now() - make_interval(days => app.retention_days('ended_conversations'));
  select count(*) into n from app.matches where status = 'ended' and ended_at < cutoff and not app.on_hold(user_a) and not app.on_hold(user_b);
  if not p_dry_run then
    delete from app.matches where status = 'ended' and ended_at < cutoff and not app.on_hold(user_a) and not app.on_hold(user_b);
  end if;
  results := results || jsonb_build_object('ended_conversations', n);

  -- The shorter of the two people's choices applies to a shared conversation.
  select count(*) into n from app.messages m
    where m.created_at < now() - (
      select make_interval(days => min(s.message_retention_days)) from app.conversation_members cm
      join app.privacy_settings s on s.user_id = cm.user_id where cm.conversation_id = m.conversation_id
    ) and not app.conversation_on_hold(m.conversation_id);
  if not p_dry_run then
    delete from app.messages m
      where m.created_at < now() - (
        select make_interval(days => min(s.message_retention_days)) from app.conversation_members cm
        join app.privacy_settings s on s.user_id = cm.user_id where cm.conversation_id = m.conversation_id
      ) and not app.conversation_on_hold(m.conversation_id);
  end if;
  results := results || jsonb_build_object('expired_messages', n);

  -- A picture to be opened once is kept for a day afterwards, so it can still be reported.
  cutoff := now() - interval '1 day';
  -- One that was reported stays until the report is settled, so that copies of it can still be found.
  select count(*) into n from app.message_attachments a join app.messages m on m.id = a.message_id
    where a.view_once and a.expires_at < cutoff and not app.is_reported(m.id) and not app.conversation_on_hold(m.conversation_id);
  if not p_dry_run then
    delete from app.message_attachments a using app.messages m
      where m.id = a.message_id and a.view_once and a.expires_at < cutoff and not app.is_reported(m.id) and not app.conversation_on_hold(m.conversation_id);
  end if;
  results := results || jsonb_build_object('opened_pictures', n);

  cutoff := now() - make_interval(days => app.retention_days('account_activity'));
  select count(*) into n from app.account_activity where occurred_at < cutoff and not app.on_hold(user_id);
  if not p_dry_run then delete from app.account_activity where occurred_at < cutoff and not app.on_hold(user_id); end if;
  results := results || jsonb_build_object('account_activity', n);

  cutoff := now() - make_interval(days => app.retention_days('notifications'));
  select count(*) into n from app.notifications where created_at < cutoff;
  if not p_dry_run then delete from app.notifications where created_at < cutoff; end if;
  results := results || jsonb_build_object('notifications', n);

  cutoff := now() - make_interval(days => app.retention_days('unsuccessful_verifications'));
  select count(*) into n from app.verifications where status in ('started', 'failed', 'expired') and started_at < cutoff and not app.on_hold(user_id);
  if not p_dry_run then
    delete from app.verifications where status in ('started', 'failed', 'expired') and started_at < cutoff and not app.on_hold(user_id);
  end if;
  results := results || jsonb_build_object('unsuccessful_verifications', n);

  cutoff := now() - make_interval(days => app.retention_days('closed_reports'));
  select count(*) into n from app.moderation_cases where status = 'closed' and closed_at < cutoff and coalesce(keep_until, '-infinity') < now();
  if not p_dry_run then
    delete from app.reports r using app.moderation_cases c
      where r.case_id = c.id and c.status = 'closed' and c.closed_at < cutoff and coalesce(c.keep_until, '-infinity') < now();
    delete from app.moderation_cases where status = 'closed' and closed_at < cutoff and coalesce(keep_until, '-infinity') < now();
  end if;
  results := results || jsonb_build_object('closed_reports', n);

  cutoff := now() - make_interval(days => app.retention_days('authority_reports'));
  select count(*) into n from app.authority_reports where made_at < cutoff;
  if not p_dry_run then delete from app.authority_reports where made_at < cutoff; end if;
  results := results || jsonb_build_object('authority_reports', n);

  cutoff := now() - make_interval(days => app.retention_days('removed_pictures'));
  select count(*) into n from app.removed_pictures where created_at < cutoff;
  if not p_dry_run then delete from app.removed_pictures where created_at < cutoff; end if;
  results := results || jsonb_build_object('removed_pictures', n);

  cutoff := now() - make_interval(days => app.retention_days('support_requests'));
  select count(*) into n from app.support_tickets where status = 'resolved' and resolved_at < cutoff;
  if not p_dry_run then delete from app.support_tickets where status = 'resolved' and resolved_at < cutoff; end if;
  results := results || jsonb_build_object('support_requests', n);

  cutoff := now() - make_interval(days => app.retention_days('active_days'));
  select count(*) into n from app.active_days where day < cutoff::date;
  if not p_dry_run then delete from app.active_days where day < cutoff::date; end if;
  results := results || jsonb_build_object('active_days', n);

  cutoff := now() - make_interval(days => app.retention_days('email_outbox'));
  select count(*) into n from app.email_outbox where created_at < cutoff;
  if not p_dry_run then delete from app.email_outbox where created_at < cutoff; end if;
  results := results || jsonb_build_object('email_outbox', n);

  cutoff := now() - make_interval(days => app.retention_days('payment_records'));
  select count(*) into n from app.payments where created_at < cutoff;
  if not p_dry_run then delete from app.payments where created_at < cutoff; end if;
  results := results || jsonb_build_object('payment_records', n);

  -- Every entry is sealed to the one before it, so only the oldest stretch can go: up to the first one
  -- that is still to be kept.
  cutoff := now() - make_interval(days => app.retention_days('audit_log'));
  select count(*) into n from app.audit_log where position < (select min(position) from app.audit_log where occurred_at >= cutoff);
  if not p_dry_run then
    delete from app.audit_log where position < (select min(position) from app.audit_log where occurred_at >= cutoff);
  end if;
  results := results || jsonb_build_object('audit_log', n);

  -- An intimate picture we took down is out of everybody's sight. It's there for a while in case somebody
  -- appeals or the police ask for it, and then the file goes for good.
  cutoff := now() - make_interval(days => app.retention_days('taken_down'));
  select count(*) into n from app.reports r
    where r.category = 'intimate_image_abuse' and r.evidence_media is not null and r.removed_at < cutoff and not app.on_hold(r.subject_id);
  if not p_dry_run then
    update app.reports r set evidence_media = null
      where r.category = 'intimate_image_abuse' and r.evidence_media is not null and r.removed_at < cutoff and not app.on_hold(r.subject_id);
    -- Photographs that are out of sight, once nobody needs to look at them again.
    delete from app.photos p where p.removed_at is not null and not app.on_hold(p.user_id) and not exists (
      select 1 from app.reports r where r.photo_id = p.id and r.status in ('open', 'in_review')
    ) and not exists (
      select 1 from app.enforcement_actions e where e.photo_id = p.id and e.revoked_at is null and (
        e.created_at >= cutoff or exists (select 1 from app.appeals x where x.action_id = e.id and x.status in ('submitted', 'in_review'))
      )
    );
  end if;
  results := results || jsonb_build_object('taken_down', n);

  if not p_dry_run then
    delete from app.rate_limits where window_start < now() - interval '2 days';
    delete from app.passes where created_at < now() - interval '180 days';
    delete from app.denied_identifiers where expires_at < now();
    delete from app.job_runs where started_at < now() - interval '90 days';
  end if;

  insert into app.retention_runs (dry_run, results) values (p_dry_run, results);
  perform app.write_audit('retention.run', null, null, null, results || jsonb_build_object('dry_run', p_dry_run));
  return results;
end
$$;

-- Suspensions and limits with an end date finish on their own. Returns how many accounts changed.
create function app.lift_expired_suspensions() returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  account record;
  n integer := 0;
begin
  for account in
    select a.id, a.status from app.accounts a
    where a.status in ('suspended', 'restricted') and exists (
      select 1 from app.enforcement_actions e where e.user_id = a.id and e.revoked_at is null and e.ends_at <= now()
    )
  loop
    if app.settle_account(account.id) <> account.status then n := n + 1; end if;
  end loop;
  return n;
end
$$;

create function app.capture_metrics(p_day date default current_date) returns void
language sql security definer
set search_path = ''
as $$
  insert into app.metrics_daily (day, daily_active, monthly_active, registrations_started, registrations_completed,
    verifications_started, verifications_passed, likes, matches, messages, reports, is_demo)
  select p_day,
    (select count(*) from app.active_days where day = p_day),
    (select count(distinct user_id) from app.active_days where day > p_day - 30 and day <= p_day),
    (select count(*) from app.accounts where created_at::date = p_day),
    (select count(*) from app.accounts where onboarded_at::date = p_day),
    (select count(*) from app.verifications where status <> 'requested' and started_at::date = p_day),
    (select count(*) from app.verifications where status = 'verified' and decided_at::date = p_day),
    (select count(*) from app.likes where created_at::date = p_day),
    (select count(*) from app.matches where created_at::date = p_day),
    (select count(*) from app.messages where created_at::date = p_day and state = 'delivered'),
    (select count(*) from app.reports where created_at::date = p_day),
    coalesce((app.setting('demonstration_mode'))::boolean, false)
  on conflict (day) do update set daily_active = excluded.daily_active, monthly_active = excluded.monthly_active,
    registrations_started = excluded.registrations_started, registrations_completed = excluded.registrations_completed,
    verifications_started = excluded.verifications_started, verifications_passed = excluded.verifications_passed,
    likes = excluded.likes, matches = excluded.matches, messages = excluded.messages, reports = excluded.reports
$$;

-- Figures for the whole business are in pounds. Pounds and euros can't be added up, so another
-- currency is counted at the rate somebody has set for it: pounds for one unit.
create function app.in_pounds(p_minor numeric, p_currency text) returns numeric
language sql stable
set search_path = ''
as $$
  select p_minor * case when p_currency = 'GBP' then 1 else (app.setting('exchange_rates')->>p_currency)::numeric end
$$;
grant execute on function app.in_pounds(numeric, text) to escarla_staff;

-- Monthly recurring revenue: live subscriptions at the price each member agreed to, annual plans
-- divided by twelve, promotions applied while they last.
create function app.current_mrr_minor() returns bigint
language sql stable security definer
set search_path = ''
as $$
  select coalesce(round(sum(
    app.in_pounds(pp.amount_minor, pp.currency)
    * case when s.promotion_periods_left > 0 then (100 - pr.percent_off) / 100.0 else 1 end
    / case pp.billing_interval when 'year' then 12.0 else 1.0 end
  )), 0)::bigint
  from app.subscriptions s
  join app.plan_prices pp on pp.id = s.price_id
  left join app.promotions pr on pr.id = s.promotion_id
  -- A contract that hasn't begun yet brings nothing in.
  where s.status in ('active', 'past_due') and s.current_period_start <= now()
$$;

-- The month so far. Runs daily, so the last run of a month is that month's final figure.
create function app.capture_month(p_month date default date_trunc('month', current_date)::date) returns void
language sql security definer
set search_path = ''
as $$
  with first_paid as (
    select user_id, min(started_at) as at from app.subscriptions group by user_id
  ),
  last_ended as (
    select s.user_id, max(s.ended_at) as at from app.subscriptions s
    where s.status = 'ended' and not exists (
      select 1 from app.subscriptions live
      where live.user_id = s.user_id and live.status in ('active', 'past_due', 'cancelling')
    )
    group by s.user_id
  ),
  -- People who joined last month, and whether they have been back a month or more after joining.
  joined as (
    select a.id, exists (
      select 1 from app.active_days d where d.user_id = a.id and d.day >= a.onboarded_at::date + 30
    ) as returned
    from app.accounts a
    where a.onboarded_at >= p_month - interval '1 month' and a.onboarded_at < p_month
  ),
  answered as (
    select extract(epoch from first_response_at - opened_at) / 60 as minutes, first_response_at <= due_at as on_time
    from app.moderation_cases
    where first_response_at >= p_month and first_response_at < p_month + interval '1 month'
  ),
  finished as (
    select extract(epoch from closed_at - opened_at) / 60 as minutes
    from app.moderation_cases
    where status = 'closed' and closed_at >= p_month and closed_at < p_month + interval '1 month'
  )
  insert into app.metrics_monthly (month, recurring_revenue_minor, paying_members, new_paying_members, churned_members,
    onboarded_members, marketing_spend_minor, retained_after_30_days, cases_opened, cases_closed, first_response_minutes,
    resolution_minutes, first_response_on_time, is_demo)
  select p_month, app.current_mrr_minor(),
    (select count(*) from app.subscriptions where status in ('active', 'past_due', 'cancelling')),
    (select count(*) from first_paid where at >= p_month and at < p_month + interval '1 month'),
    (select count(*) from last_ended where at >= p_month and at < p_month + interval '1 month'),
    (select count(*) from app.accounts where onboarded_at >= p_month and onboarded_at < p_month + interval '1 month'),
    (select coalesce(sum(amount_minor), 0) from app.marketing_spend where month = p_month),
    (select round(avg(returned::integer), 4) from joined),
    (select count(*) from app.moderation_cases where opened_at >= p_month and opened_at < p_month + interval '1 month'),
    (select count(*) from finished),
    (select round(percentile_cont(0.5) within group (order by minutes)) from answered),
    (select round(percentile_cont(0.5) within group (order by minutes)) from finished),
    (select round(avg(on_time::integer), 4) from answered),
    coalesce((app.setting('demonstration_mode'))::boolean, false)
  on conflict (month) do update set recurring_revenue_minor = excluded.recurring_revenue_minor,
    paying_members = excluded.paying_members, new_paying_members = excluded.new_paying_members,
    churned_members = excluded.churned_members, onboarded_members = excluded.onboarded_members,
    marketing_spend_minor = excluded.marketing_spend_minor, retained_after_30_days = excluded.retained_after_30_days,
    cases_opened = excluded.cases_opened, cases_closed = excluded.cases_closed,
    first_response_minutes = excluded.first_response_minutes, resolution_minutes = excluded.resolution_minutes,
    first_response_on_time = excluded.first_response_on_time
$$;
grant execute on function app.current_mrr_minor() to escarla_staff;
