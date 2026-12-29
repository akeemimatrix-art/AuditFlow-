create table public.preview_usage (
  job_id uuid primary key,
  user_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now()
);
create index on public.preview_usage (user_id, created_at);
alter table public.preview_usage enable row level security;

create function public.track_preview() returns trigger language plpgsql security definer set search_path = '' as $$
declare used int; visible int;
begin
  if tg_op = 'UPDATE' then
    if new.status = 'failed' then delete from public.preview_usage where job_id = new.id; end if;
    return new;
  end if;
  select count(*) into used from public.preview_usage where user_id = new.user_id and created_at >= now() - interval '24 hours';
  select count(*) into visible from public.audit_jobs where user_id = new.user_id and status <> 'failed' and created_at >= now() - interval '24 hours';
  -- Only blocks when audits were deleted; otherwise the functions show their own limit message.
  if used >= 3 and used > visible then raise exception 'daily preview limit reached'; end if;
  insert into public.preview_usage (job_id, user_id) values (new.id, new.user_id);
  return new;
end $$;
revoke execute on function public.track_preview() from public, anon, authenticated;
create trigger track_preview_insert before insert on public.audit_jobs for each row execute function public.track_preview();
create trigger track_preview_fail after update of status on public.audit_jobs for each row execute function public.track_preview();

do $$ declare p record; begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'audit_jobs' and cmd = 'DELETE' loop
    execute format('drop policy %I on public.audit_jobs', p.policyname);
  end loop;
end $$;
-- An audit can't be deleted while it is running or being unlocked, so a reserved credit is never lost.
create policy delete_own_finished_jobs on public.audit_jobs for delete to authenticated
  using (user_id = (select auth.uid()) and status not in ('running','unlocking'));
