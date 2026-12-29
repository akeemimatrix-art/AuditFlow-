create table public.audit_raw (
  job_id uuid primary key references public.audit_jobs on delete cascade,
  findings jsonb not null
);
-- No policies on purpose: only the server can read locked findings.
alter table public.audit_raw enable row level security;
