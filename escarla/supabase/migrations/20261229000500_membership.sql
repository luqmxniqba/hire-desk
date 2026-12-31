-- Membership: configurable plans and prices, subscriptions, payments and refunds.
--
-- Shaped around Part 4 Chapter 2 of the Digital Markets, Competition and Consumers Act 2024
-- (subscription contracts), in force in the UK from 1 January 2027: cooling-off periods at the
-- start and on annual renewal, reminder notices, straightforward online exit and end-of-contract
-- notices. The dates each duty depends on are stored, not recalculated from memory.
--
-- There is deliberately no table, column or function here that can move money between members.

create table app.plans (
  slug text primary key check (slug in ('standard', 'premium', 'elite')),
  position smallint not null,
  active boolean not null default true,
  entitlements jsonb not null,
  updated_at timestamptz not null default now()
);
create trigger plans_touch before update on app.plans
  for each row execute function app.touch_updated_at();

create table app.plan_prices (
  id uuid primary key default gen_random_uuid(),
  plan_slug text not null references app.plans (slug),
  billing_interval app.billing_interval not null,
  currency char(3) not null,
  amount_minor integer not null check (amount_minor > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid
);
-- Prices are never edited, only superseded: existing members keep the row they agreed to.
create unique index plan_prices_current_idx
  on app.plan_prices (plan_slug, billing_interval, currency) where active;

create table app.promotions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{4,20}$'),
  percent_off smallint not null check (percent_off between 1 and 100),
  -- How many billing periods the reduction applies to before the standard price.
  periods smallint not null default 1 check (periods between 1 and 12),
  plan_slug text references app.plans (slug),
  billing_interval app.billing_interval,
  new_members_only boolean not null default true,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  max_redemptions integer,
  redeemed integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid
);

create table app.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.accounts (id) on delete cascade,
  plan_slug text not null references app.plans (slug),
  price_id uuid not null references app.plan_prices (id),
  -- A move to a lower plan waits for the period already paid for to finish.
  next_price_id uuid references app.plan_prices (id),
  -- Set while the introductory price applies, counting the reduced periods still to come.
  promotion_id uuid references app.promotions (id),
  promotion_periods_left smallint not null default 0,
  status app.subscription_status not null default 'active',
  provider text not null,
  provider_reference text not null unique,
  started_at timestamptz not null default now(),
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz not null,
  -- The member asked for access to begin at once, which is what permits a proportionate charge
  -- if they change their mind inside the cooling-off period.
  immediate_access_consent_at timestamptz,
  cooling_off_ends_at timestamptz not null,
  renewal_cooling_off_ends_at timestamptz,
  next_reminder_at timestamptz,
  last_reminder_at timestamptz,
  cancelled_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index subscriptions_one_live_idx on app.subscriptions (user_id)
  where status in ('active', 'past_due', 'cancelling');
create index subscriptions_period_idx on app.subscriptions (current_period_end)
  where status in ('active', 'past_due', 'cancelling');
create index subscriptions_reminder_idx on app.subscriptions (next_reminder_at)
  where status = 'active' and next_reminder_at is not null;
create trigger subscriptions_touch before update on app.subscriptions
  for each row execute function app.touch_updated_at();

create sequence app.invoice_seq start 100001;

create table app.payments (
  id uuid primary key default gen_random_uuid(),
  -- Tax law outlives an account: on erasure the invoice stays, without a name attached.
  user_id uuid references app.accounts (id) on delete set null,
  subscription_id uuid references app.subscriptions (id) on delete set null,
  invoice_number text not null unique default ('ESC-' || nextval('app.invoice_seq')::text),
  plan_slug text not null,
  billing_interval app.billing_interval not null,
  currency char(3) not null,
  amount_minor integer not null check (amount_minor >= 0),
  refunded_minor integer not null default 0,
  status app.payment_status not null,
  provider text not null,
  provider_reference text not null unique,
  period_start timestamptz not null,
  period_end timestamptz not null,
  created_at timestamptz not null default now(),
  check (refunded_minor between 0 and amount_minor)
);
create index payments_user_idx on app.payments (user_id, created_at desc);
create index payments_time_idx on app.payments (created_at);

create table app.refund_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.accounts (id) on delete cascade,
  payment_id uuid not null references app.payments (id) on delete cascade,
  kind app.refund_kind not null,
  amount_minor integer not null check (amount_minor > 0),
  reason text not null default '' check (char_length(reason) <= 1000),
  status app.refund_status not null default 'submitted',
  created_at timestamptz not null default now(),
  due_at timestamptz not null default (now() + interval '14 days'),
  decided_at timestamptz,
  decided_by uuid,
  decision_note text
);
create index refund_requests_queue_idx on app.refund_requests (status, due_at);
create unique index refund_requests_one_open_idx on app.refund_requests (payment_id)
  where status in ('submitted', 'approved');

-- What a member may currently do. Falls back to Standard, which is free and never expires.
create function app.plan_of(p_user uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select s.plan_slug from app.subscriptions s
    where s.user_id = p_user
      -- A contract waiting out its cooling-off period has been agreed but hasn't begun.
      and s.current_period_start <= now()
      and case s.status
        -- Renewals run on a schedule, so nobody in good standing lapses while waiting for theirs.
        when 'active' then s.current_period_end > now() - interval '2 days'
        -- A failed payment is retried for two weeks before anything changes.
        when 'past_due' then s.current_period_end > now() - interval '15 days'
        when 'cancelling' then s.current_period_end > now()
        else false
      end
    order by s.started_at desc limit 1
  ), 'standard')
$$;

create function app.entitlement(p_user uuid, p_key text) returns jsonb
language sql stable security definer
set search_path = ''
as $$ select entitlements -> p_key from app.plans where slug = app.plan_of(p_user) $$;

create function app.entitled(p_user uuid, p_key text) returns boolean
language sql stable security definer
set search_path = ''
as $$ select coalesce((app.entitlement(p_user, p_key))::boolean, false) $$;

-- Named in the policy for private notes. Everything else reaches these through its own function.
grant execute on function app.entitled(uuid, text) to authenticated;
