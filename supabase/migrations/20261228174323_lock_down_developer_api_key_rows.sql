drop policy if exists "Users can view their own developer API keys" on public.developer_api_keys;
revoke all on public.developer_api_keys from anon, authenticated;
