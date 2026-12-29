-- Charges once per (user, zip, look). Repeating the same repair is free.
create function public.charge_repair(p_user uuid, p_ref text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.profiles where id = p_user for update;
  if exists (select 1 from public.credit_ledger where payment_ref = p_ref and user_id = p_user) then return true; end if;
  update public.profiles set credits = credits - 1 where id = p_user and credits >= 1;
  if not found then return false; end if;
  insert into public.credit_ledger (user_id, delta, reason, payment_ref) values (p_user, -1, 'reserve', p_ref);
  return true;
end $$;
revoke execute on function public.charge_repair(uuid, text) from public, anon, authenticated;
grant execute on function public.charge_repair(uuid, text) to service_role;
