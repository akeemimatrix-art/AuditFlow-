alter table public.payment_orders drop constraint payment_orders_currency_check;
alter table public.payment_orders add constraint payment_orders_currency_check check (currency in ('USD','UGX','KES','TZS','BIF','RWF','NGN','GHS','XOF','ZMW','SLE','CDF','XAF'));
