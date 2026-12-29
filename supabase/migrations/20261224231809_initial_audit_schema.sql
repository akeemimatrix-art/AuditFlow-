create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  credits int not null default 0 check (credits >= 0),
  created_at timestamptz not null default now()
);
create table public.audit_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  url text not null,
  status text not null default 'queued' check (status in ('queued','running','preview_ready','unlocking','complete','failed')),
  unlocked boolean not null default false,
  preview jsonb,
  ip_hash text,
  created_at timestamptz not null default now()
);
create index on public.audit_jobs (user_id, created_at);
create index on public.audit_jobs (ip_hash, created_at);
create table public.audit_reports (
  job_id uuid primary key references public.audit_jobs on delete cascade,
  report jsonb not null
);
create table public.credit_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles on delete cascade,
  delta int not null,
  reason text not null check (reason in ('purchase','reserve','refund')),
  job_id uuid references public.audit_jobs on delete set null,
  payment_ref text unique,
  created_at timestamptz not null default now()
);
create index on public.credit_ledger (user_id);
create index on public.credit_ledger (job_id);

alter table public.profiles enable row level security;
alter table public.audit_jobs enable row level security;
alter table public.audit_reports enable row level security;
alter table public.credit_ledger enable row level security;

create policy own_profile on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy own_jobs on public.audit_jobs for select to authenticated using (user_id = (select auth.uid()));
create policy own_unlocked_reports on public.audit_reports for select to authenticated using (
  exists (select 1 from public.audit_jobs j where j.id = job_id and j.user_id = (select auth.uid()) and j.unlocked));
create policy own_ledger on public.credit_ledger for select to authenticated using (user_id = (select auth.uid()));

create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin insert into public.profiles (id) values (new.id); return new; end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create function public.reserve_credit(p_user uuid, p_job uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.audit_jobs set status = 'unlocking' where id = p_job and user_id = p_user and status = 'preview_ready' and not unlocked;
  if not found then raise exception 'audit not available'; end if;
  update public.profiles set credits = credits - 1 where id = p_user and credits >= 1;
  if not found then raise exception 'no credits'; end if;
  insert into public.credit_ledger (user_id, delta, reason, job_id) values (p_user, -1, 'reserve', p_job);
end $$;

create function public.complete_unlock(p_job uuid, p_report jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.audit_jobs set status = 'complete', unlocked = true where id = p_job and status = 'unlocking';
  if not found then raise exception 'not unlocking'; end if;
  insert into public.audit_reports (job_id, report) values (p_job, p_report);
end $$;

create function public.refund_credit(p_job uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  update public.audit_jobs set status = 'preview_ready' where id = p_job and status = 'unlocking' returning user_id into v_user;
  if v_user is null then return; end if;
  update public.profiles set credits = credits + 1 where id = v_user;
  insert into public.credit_ledger (user_id, delta, reason, job_id) values (v_user, 1, 'refund', p_job);
end $$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.reserve_credit(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.complete_unlock(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.refund_credit(uuid) from public, anon, authenticated;
grant execute on function public.reserve_credit(uuid, uuid), public.complete_unlock(uuid, jsonb), public.refund_credit(uuid) to service_role;
