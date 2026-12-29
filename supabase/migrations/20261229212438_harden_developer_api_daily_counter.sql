-- Harden the Developer API rate counter against search_path shadowing.
CREATE OR REPLACE FUNCTION public.consume_developer_api_key(p_key_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  current_count integer;
BEGIN
  UPDATE public.developer_api_keys
  SET requests_today = CASE
        WHEN usage_date = CURRENT_DATE THEN requests_today + 1
        ELSE 1
      END,
      usage_date = CURRENT_DATE,
      last_used_at = pg_catalog.now()
  WHERE id = p_key_id
    AND revoked_at IS NULL
  RETURNING requests_today INTO current_count;

  RETURN coalesce(current_count, 0);
END;
$function$;

REVOKE ALL ON FUNCTION public.consume_developer_api_key(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.consume_developer_api_key(uuid) TO service_role;
