create table public.payment_orders (
  reference text primary key,
  user_id uuid not null references public.profiles on delete cascade,
  credits int not null check (credits > 0),
  amount int not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending','paid','failed')),
  created_at timestamptz not null default now()
);
create index on public.payment_orders (user_id, created_at);
alter table public.payment_orders enable row level security;
create policy own_orders on public.payment_orders for select to authenticated using (user_id = (select auth.uid()));
create table public.payment_events (
  id bigint generated always as identity primary key,
  verified boolean not null,
  header_names text,
  body text,
  created_at timestamptz not null default now()
);
-- Server only: no policies.
alter table public.payment_events enable row level security;
