alter table public.profiles
  add column plan text not null default 'free' check (plan in ('free','plus','pro')),
  add column plan_started timestamptz,
  add column plan_until timestamptz;
alter table public.credit_ledger drop constraint credit_ledger_reason_check;
alter table public.credit_ledger add constraint credit_ledger_reason_check check (reason in ('purchase','reserve','refund','plan','plan_refund'));

create or replace function public.reserve_credit(p_user uuid, p_job uuid) returns void language plpgsql security definer set search_path = '' as $$
declare p public.profiles; used int; quota int;
begin
  select * into p from public.profiles where id = p_user for update;
  update public.audit_jobs set status = 'unlocking' where id = p_job and user_id = p_user and status = 'preview_ready' and not unlocked;
  if not found then raise exception 'audit not available'; end if;
  quota := case when p.plan_until > now() then case p.plan when 'plus' then 15 when 'pro' then 50 else 0 end else 0 end;
  select count(*) filter (where reason = 'plan') - count(*) filter (where reason = 'plan_refund') into used
    from public.credit_ledger where user_id = p_user and created_at >= p.plan_started;
  if used < quota then
    insert into public.credit_ledger (user_id, delta, reason, job_id) values (p_user, 0, 'plan', p_job);
    return;
  end if;
  update public.profiles set credits = credits - 1 where id = p_user and credits >= 1;
  if not found then raise exception 'no credits'; end if;
  insert into public.credit_ledger (user_id, delta, reason, job_id) values (p_user, -1, 'reserve', p_job);
end $$;

create or replace function public.refund_credit(p_job uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_reason text;
begin
  update public.audit_jobs set status = 'preview_ready' where id = p_job and status = 'unlocking' returning user_id into v_user;
  if v_user is null then return; end if;
  select reason into v_reason from public.credit_ledger where job_id = p_job and reason in ('plan','reserve') order by id desc limit 1;
  if v_reason = 'plan' then
    insert into public.credit_ledger (user_id, delta, reason, job_id) values (v_user, 0, 'plan_refund', p_job);
  else
    update public.profiles set credits = credits + 1 where id = v_user;
    insert into public.credit_ledger (user_id, delta, reason, job_id) values (v_user, 1, 'refund', p_job);
  end if;
end $$;
