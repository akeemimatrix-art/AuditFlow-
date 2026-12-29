create or replace function public.get_exchangerate_api_key()
returns text
language sql
stable
security definer
set search_path = pg_catalog, vault
as $function$
  select s.decrypted_secret
  from vault.decrypted_secrets as s
  where s.name = 'EXCHANGERATE_API_KEY'
    and (auth.jwt() ->> 'role') = 'service_role'
  order by s.created_at desc
  limit 1;
$function$;

revoke all on function public.get_exchangerate_api_key() from public;
revoke all on function public.get_exchangerate_api_key() from anon, authenticated;
grant execute on function public.get_exchangerate_api_key() to service_role;
comment on function public.get_exchangerate_api_key() is
  'Returns the ExchangeRate-API credential only to trusted service_role Edge Functions; secret is stored encrypted in Supabase Vault.';
