alter table public.audit_jobs add column status_at timestamptz not null default now();

create function public.touch_status() returns trigger language plpgsql set search_path = '' as $$
begin if new.status is distinct from old.status then new.status_at = now(); end if; return new; end $$;
create trigger audit_status_at before update on public.audit_jobs for each row execute function public.touch_status();

-- Safe to call twice with the same payment reference: credits are added once.
create function public.grant_credits(p_user uuid, p_credits int, p_ref text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_credits <= 0 or coalesce(p_ref, '') = '' then raise exception 'invalid grant'; end if;
  insert into public.credit_ledger (user_id, delta, reason, payment_ref) values (p_user, p_credits, 'purchase', p_ref)
    on conflict (payment_ref) do nothing;
  if not found then return false; end if;
  update public.profiles set credits = credits + p_credits where id = p_user;
  return true;
end $$;

create function public.recover_stuck_audits() returns void language plpgsql security definer set search_path = '' as $$
declare j record;
begin
  update public.audit_jobs set status = 'failed' where status in ('queued','running') and status_at < now() - interval '10 minutes';
  for j in select id from public.audit_jobs where status = 'unlocking' and status_at < now() - interval '10 minutes' loop
    perform public.refund_credit(j.id);
  end loop;
end $$;

revoke execute on function public.touch_status() from public, anon, authenticated;
revoke execute on function public.grant_credits(uuid, int, text) from public, anon, authenticated;
revoke execute on function public.recover_stuck_audits() from public, anon, authenticated;
grant execute on function public.grant_credits(uuid, int, text) to service_role;

create extension if not exists pg_cron;
select cron.schedule('recover-stuck-audits', '*/10 * * * *', 'select public.recover_stuck_audits()');
