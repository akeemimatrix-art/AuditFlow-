create extension if not exists pg_net;
-- One row per report that has been emailed. Server only: no policies.
create table public.report_emails (
  job_id uuid primary key references public.audit_jobs on delete cascade,
  sent_at timestamptz not null default now()
);
alter table public.report_emails enable row level security;

create function public.notify_report_ready() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform net.http_post(
      url := 'https://ectjbtxbydmpxciqsfvy.supabase.co/functions/v1/notify-report',
      body := jsonb_build_object('job_id', new.job_id),
      headers := '{"Content-Type":"application/json"}'::jsonb);
  exception when others then
    raise warning 'report email not queued: %', sqlerrm; -- never block the report
  end;
  return new;
end $$;
revoke execute on function public.notify_report_ready() from public, anon, authenticated;
create trigger notify_report_ready after insert on public.audit_reports for each row execute function public.notify_report_ready();
