
create or replace function public.activate_developer_api_order(p_reference text)
returns boolean language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  order_row public.developer_api_orders%rowtype;
  period_start timestamptz;
begin
  select * into order_row
  from public.developer_api_orders
  where reference = p_reference
  for update;

  if not found then return false; end if;
  if order_row.status = 'paid' then
    return exists(select 1 from public.developer_api_passes where reference = p_reference);
  end if;
  if order_row.status <> 'pending' then return false; end if;

  update public.developer_api_orders
  set status = 'paid', paid_at = now()
  where reference = p_reference and status = 'pending';
  if not found then return false; end if;

  select greatest(
    now(),
    coalesce((select max(expires_at) from public.developer_api_passes where user_id = order_row.user_id), now()),
    coalesce((select plan_until from public.profiles
      where id = order_row.user_id and plan in ('plus','pro') and plan_until > now()), now())
  ) into period_start;

  insert into public.developer_api_passes(reference,user_id,starts_at,expires_at)
  values (
    order_row.reference, order_row.user_id, period_start,
    period_start + make_interval(days => order_row.access_days)
  )
  on conflict (reference) do nothing;
  return true;
end;
$$;
revoke all on function public.activate_developer_api_order(text) from public, anon, authenticated;
grant execute on function public.activate_developer_api_order(text) to service_role;

