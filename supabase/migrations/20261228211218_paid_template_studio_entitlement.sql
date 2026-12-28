create schema if not exists auditflow_private;
revoke all on schema auditflow_private from public, anon, authenticated;
grant usage on schema auditflow_private to authenticated;

create or replace function auditflow_private.has_template_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
    or exists (
      select 1
      from public.credit_ledger as cl
      where cl.user_id = (select auth.uid())
        and cl.reason = 'purchase'
        and cl.delta > 0
    )
    or exists (
      select 1
      from public.profiles as p
      where p.id = (select auth.uid())
        and p.plan in ('plus', 'pro')
        and p.plan_until > now()
    );
$function$;

revoke all on function auditflow_private.has_template_access() from public, anon;
grant execute on function auditflow_private.has_template_access() to authenticated;

drop policy if exists "Published templates are visible" on public.design_templates;
create policy "Paid customers can read published templates"
on public.design_templates
for select
to authenticated
using (
  auditflow_private.has_template_access()
  and (
    is_published = true
    or (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  )
);

revoke select on public.design_templates from anon, public;
grant select on public.design_templates to authenticated;

update storage.buckets
set public = false
where id = 'templates';

drop policy if exists "Anyone can read published template images" on storage.objects;
create policy "Paid customers can read template images"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'templates'
  and auditflow_private.has_template_access()
);
