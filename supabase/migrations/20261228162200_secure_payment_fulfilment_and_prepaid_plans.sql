-- Payment fulfilment and prepaid Plus/Pro plan access.
-- Applied to Supabase project ectjbtxbydmpxciqsfvy as migration
-- 20261228162200_secure_payment_fulfilment_and_prepaid_plans.

create table if not exists public.plan_orders (
  reference text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan text not null check (plan in ('plus','pro')),
  billing_cycle text not null check (billing_cycle in ('monthly','yearly')),
  amount numeric(14,2) not null check (amount > 0),
  currency text not null check (currency in ('USD','UGX','KES','TZS','BIF','RWF','NGN','GHS','XOF','ZMW','SLE','CDF','XAF')),
  status text not null default 'pending' check (status in ('pending','paid','failed')),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  access_started_at timestamptz,
  access_ends_at timestamptz
);

alter table public.plan_orders enable row level security;
grant select on public.plan_orders to authenticated;
revoke insert, update, delete on public.plan_orders from anon, authenticated;
drop policy if exists own_plan_orders on public.plan_orders;
create policy own_plan_orders on public.plan_orders
for select to authenticated
using ((select auth.uid()) = user_id);

create index if not exists plan_orders_user_created_idx
  on public.plan_orders(user_id, created_at desc);

-- Atomic, idempotent fulfilment for a verified credit purchase.
create or replace function public.settle_credit_order(p_reference text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.payment_orders;
  v_ledger public.credit_ledger;
  v_inserted integer;
begin
  select * into v_order
  from public.payment_orders
  where reference = p_reference
  for update;

  if not found then raise exception 'payment order not found'; end if;

  if v_order.status = 'paid' then
    select * into v_ledger
    from public.credit_ledger
    where payment_ref = v_order.reference;
    if not found or v_ledger.user_id <> v_order.user_id
       or v_ledger.delta <> v_order.credits or v_ledger.reason <> 'purchase' then
      raise exception 'paid order does not match its credit ledger';
    end if;
    return true;
  end if;

  if v_order.status <> 'pending' then raise exception 'payment order is not pending'; end if;

  perform 1 from public.profiles where id = v_order.user_id for update;
  if not found then raise exception 'customer profile not found'; end if;

  insert into public.credit_ledger(user_id, delta, reason, payment_ref)
  values (v_order.user_id, v_order.credits, 'purchase', v_order.reference)
  on conflict (payment_ref) do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted = 1 then
    update public.profiles
      set credits = credits + v_order.credits
      where id = v_order.user_id;
    if not found then raise exception 'could not update customer credit balance'; end if;
  else
    select * into v_ledger
    from public.credit_ledger
    where payment_ref = v_order.reference;
    if not found or v_ledger.user_id <> v_order.user_id
       or v_ledger.delta <> v_order.credits or v_ledger.reason <> 'purchase' then
      raise exception 'existing credit grant does not match this order';
    end if;
  end if;

  update public.payment_orders
    set status = 'paid'
    where reference = v_order.reference and status = 'pending';
  if not found then raise exception 'could not mark payment order as paid'; end if;

  return true;
end;
$$;

-- Harden the generic grant helper against duplicate grants and missing profiles.
create or replace function public.grant_credits(p_user uuid, p_credits integer, p_ref text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted integer;
begin
  if p_credits <= 0 or coalesce(p_ref, '') = '' then raise exception 'invalid grant'; end if;
  perform 1 from public.profiles where id = p_user for update;
  if not found then raise exception 'customer profile not found'; end if;

  insert into public.credit_ledger(user_id, delta, reason, payment_ref)
  values (p_user, p_credits, 'purchase', p_ref)
  on conflict (payment_ref) do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted = 0 then return false; end if;

  update public.profiles set credits = credits + p_credits where id = p_user;
  if not found then raise exception 'could not update customer credit balance'; end if;
  return true;
end;
$$;

-- Activate the prepaid plan only when the payment provider has confirmed it.
create or replace function public.activate_plan_order(p_reference text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.plan_orders;
  v_profile public.profiles;
  v_started timestamptz;
  v_ends timestamptz;
begin
  select * into v_order
  from public.plan_orders
  where reference = p_reference
  for update;

  if not found then raise exception 'plan order not found'; end if;
  if v_order.status = 'paid' then return true; end if;
  if v_order.status <> 'pending' then raise exception 'plan order is not pending'; end if;

  select * into v_profile
  from public.profiles
  where id = v_order.user_id
  for update;
  if not found then raise exception 'customer profile not found'; end if;

  v_started := now();
  v_ends := greatest(coalesce(v_profile.plan_until, now()), now())
    + case when v_order.billing_cycle = 'yearly'
           then interval '1 year' else interval '1 month' end;

  update public.profiles
  set plan = v_order.plan,
      plan_started = v_started,
      plan_until = v_ends
  where id = v_order.user_id;
  if not found then raise exception 'could not activate customer plan'; end if;

  update public.plan_orders
  set status = 'paid',
      paid_at = now(),
      access_started_at = v_started,
      access_ends_at = v_ends
  where reference = v_order.reference and status = 'pending';
  if not found then raise exception 'could not mark plan order as paid'; end if;

  return true;
end;
$$;

-- Enforce monthly, rather than annual-term, audit allowances.
create or replace function public.reserve_credit(p_user uuid, p_job uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.profiles;
  used integer;
  quota integer;
  period_start timestamptz;
begin
  select * into p from public.profiles where id = p_user for update;
  if not found then raise exception 'customer profile not found'; end if;

  update public.audit_jobs
    set status = 'unlocking'
    where id = p_job and user_id = p_user
      and status = 'preview_ready' and not unlocked;
  if not found then raise exception 'audit not available'; end if;

  quota := case
    when p.plan_until > now() then
      case p.plan when 'plus' then 15 when 'pro' then 50 else 0 end
    else 0
  end;

  period_start := greatest(
    coalesce(p.plan_started, now()),
    date_trunc('month', now())
  );

  select
    count(*) filter (where reason = 'plan')
    - count(*) filter (where reason = 'plan_refund')
  into used
  from public.credit_ledger
  where user_id = p_user and created_at >= period_start;

  if coalesce(used, 0) < quota then
    insert into public.credit_ledger(user_id, delta, reason, job_id)
    values (p_user, 0, 'plan', p_job);
    return;
  end if;

  update public.profiles set credits = credits - 1
    where id = p_user and credits >= 1;
  if not found then raise exception 'no credits'; end if;

  insert into public.credit_ledger(user_id, delta, reason, job_id)
  values (p_user, -1, 'reserve', p_job);
end;
$$;

revoke all on function public.settle_credit_order(text) from public, anon, authenticated;
grant execute on function public.settle_credit_order(text) to service_role;

revoke all on function public.activate_plan_order(text) from public, anon, authenticated;
grant execute on function public.activate_plan_order(text) to service_role;

revoke all on function public.grant_credits(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.grant_credits(uuid, integer, text) to service_role;

revoke all on function public.reserve_credit(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reserve_credit(uuid, uuid) to service_role;
