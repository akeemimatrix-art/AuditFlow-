create table if not exists public.developer_api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'Default key' check (char_length(name) between 1 and 80),
  key_prefix text not null unique,
  key_hash text not null unique,
  requests_today integer not null default 0 check (requests_today >= 0),
  usage_date date not null default current_date,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists developer_api_keys_user_created_idx on public.developer_api_keys(user_id, created_at desc);
alter table public.developer_api_keys enable row level security;
drop policy if exists "Users can view their own developer API keys" on public.developer_api_keys;
create policy "Users can view their own developer API keys" on public.developer_api_keys
 for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.developer_api_keys from anon, authenticated;
grant select on public.developer_api_keys to authenticated;

create table if not exists public.developer_api_orders (
  reference text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  access_days integer not null check (access_days in (30,90,365)),
  amount numeric(12,2) not null check (amount > 0),
  currency text not null check (currency in ('USD','UGX','KES','TZS','BIF','RWF','NGN','GHS','XOF','ZMW','SLE','CDF','XAF')),
  status text not null default 'pending' check (status in ('pending','paid','failed')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists developer_api_orders_user_status_idx on public.developer_api_orders(user_id,status,created_at desc);
alter table public.developer_api_orders enable row level security;
drop policy if exists "Users can view their own developer API orders" on public.developer_api_orders;
create policy "Users can view their own developer API orders" on public.developer_api_orders
 for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.developer_api_orders from anon, authenticated;
grant select on public.developer_api_orders to authenticated;

create table if not exists public.developer_api_passes (
  reference text primary key references public.developer_api_orders(reference),
  user_id uuid not null references auth.users(id) on delete cascade,
  starts_at timestamptz not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (expires_at > starts_at)
);
create index if not exists developer_api_passes_user_expiry_idx on public.developer_api_passes(user_id, expires_at desc);
alter table public.developer_api_passes enable row level security;
drop policy if exists "Users can view their own developer API passes" on public.developer_api_passes;
create policy "Users can view their own developer API passes" on public.developer_api_passes
 for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.developer_api_passes from anon, authenticated;
grant select on public.developer_api_passes to authenticated;

create table if not exists public.design_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 100),
  description text not null default '' check (char_length(description) <= 500),
  category text not null default 'General' check (char_length(category) between 1 and 60),
  image_path text not null,
  prompt_instructions text not null default '' check (char_length(prompt_instructions) <= 12000),
  is_published boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists design_templates_published_created_idx on public.design_templates(is_published, created_at desc);
alter table public.design_templates enable row level security;
drop policy if exists "Published templates are visible" on public.design_templates;
create policy "Published templates are visible" on public.design_templates
 for select using (is_published = true or (select auth.jwt()->'app_metadata'->>'role') = 'admin');
drop policy if exists "Admins can create templates" on public.design_templates;
create policy "Admins can create templates" on public.design_templates
 for insert to authenticated with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
drop policy if exists "Admins can update templates" on public.design_templates;
create policy "Admins can update templates" on public.design_templates
 for update to authenticated using ((select auth.jwt()->'app_metadata'->>'role') = 'admin')
 with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
drop policy if exists "Admins can delete templates" on public.design_templates;
create policy "Admins can delete templates" on public.design_templates
 for delete to authenticated using ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
grant select on public.design_templates to anon, authenticated;
grant insert, update, delete on public.design_templates to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('templates','templates',true,8388608,array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 8388608, allowed_mime_types = array['image/png','image/jpeg','image/webp'];
drop policy if exists "Anyone can read published template images" on storage.objects;
create policy "Anyone can read published template images" on storage.objects
 for select using (bucket_id = 'templates');
drop policy if exists "Admins can upload template images" on storage.objects;
create policy "Admins can upload template images" on storage.objects
 for insert to authenticated with check (
   bucket_id = 'templates' and (select auth.jwt()->'app_metadata'->>'role') = 'admin'
 );
drop policy if exists "Admins can update template images" on storage.objects;
create policy "Admins can update template images" on storage.objects
 for update to authenticated using (
   bucket_id = 'templates' and (select auth.jwt()->'app_metadata'->>'role') = 'admin'
 ) with check (
   bucket_id = 'templates' and (select auth.jwt()->'app_metadata'->>'role') = 'admin'
 );
drop policy if exists "Admins can delete template images" on storage.objects;
create policy "Admins can delete template images" on storage.objects
 for delete to authenticated using (
   bucket_id = 'templates' and (select auth.jwt()->'app_metadata'->>'role') = 'admin'
 );

create or replace function public.consume_developer_api_key(p_key_id uuid)
returns integer language plpgsql security definer set search_path = public, pg_temp
as $$
declare current_count integer;
begin
 update public.developer_api_keys
 set requests_today = case when usage_date = current_date then requests_today + 1 else 1 end,
     usage_date = current_date, last_used_at = now()
 where id = p_key_id and revoked_at is null
 returning requests_today into current_count;
 return coalesce(current_count, 0);
end;
$$;
revoke all on function public.consume_developer_api_key(uuid) from public, anon, authenticated;
grant execute on function public.consume_developer_api_key(uuid) to service_role;

create or replace function public.activate_developer_api_order(p_reference text)
returns boolean language plpgsql security definer set search_path = public, pg_temp
as $$
declare order_row public.developer_api_orders%rowtype;
declare period_start timestamptz;
begin
 select * into order_row from public.developer_api_orders where reference = p_reference for update;
 if not found then return false; end if;
 if order_row.status = 'paid' then
   return exists(select 1 from public.developer_api_passes where reference = p_reference);
 end if;
 if order_row.status <> 'pending' then return false; end if;
 update public.developer_api_orders set status = 'paid', paid_at = now()
 where reference = p_reference and status = 'pending';
 if not found then return false; end if;
 select greatest(now(), coalesce(max(expires_at), now())) into period_start
 from public.developer_api_passes where user_id = order_row.user_id;
 insert into public.developer_api_passes(reference,user_id,starts_at,expires_at)
 values (order_row.reference,order_row.user_id,period_start,period_start + make_interval(days => order_row.access_days))
 on conflict (reference) do nothing;
 return true;
end;
$$;
revoke all on function public.activate_developer_api_order(text) from public, anon, authenticated;
grant execute on function public.activate_developer_api_order(text) to service_role;

update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
where id = (select id from auth.users order by created_at asc limit 1)
  and (select count(*) from auth.users) = 1
  and coalesce(raw_app_meta_data->>'role','') = '';