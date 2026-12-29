alter table public.payment_orders add column currency text not null default 'UGX' check (currency in ('UGX','USD'));
