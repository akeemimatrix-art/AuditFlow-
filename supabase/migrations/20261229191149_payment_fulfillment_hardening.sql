-- Harden the Developer API pass settlement RPC against public-schema shadowing.
-- It is callable only by the trusted payment Edge Function service role.

CREATE OR REPLACE FUNCTION public.activate_developer_api_order(p_reference text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  order_row public.developer_api_orders%rowtype;
  period_start timestamptz;
BEGIN
  SELECT * INTO order_row
  FROM public.developer_api_orders
  WHERE reference = p_reference
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF order_row.status = 'paid' THEN
    RETURN EXISTS (
      SELECT 1
      FROM public.developer_api_passes pass
      WHERE pass.reference = p_reference
        AND pass.user_id = order_row.user_id
        AND pass.expires_at = pass.starts_at + pg_catalog.make_interval(days => order_row.access_days)
    );
  END IF;

  IF order_row.status <> 'pending' THEN
    RETURN false;
  END IF;

  UPDATE public.developer_api_orders
  SET status = 'paid', paid_at = pg_catalog.now()
  WHERE reference = p_reference AND status = 'pending';

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  SELECT greatest(
    pg_catalog.now(),
    coalesce(
      (SELECT max(expires_at)
       FROM public.developer_api_passes
       WHERE user_id = order_row.user_id),
      pg_catalog.now()
    ),
    coalesce(
      (SELECT plan_until
       FROM public.profiles
       WHERE id = order_row.user_id
         AND plan IN ('plus','pro')
         AND plan_until > pg_catalog.now()),
      pg_catalog.now()
    )
  ) INTO period_start;

  INSERT INTO public.developer_api_passes(reference,user_id,starts_at,expires_at)
  VALUES (
    order_row.reference,
    order_row.user_id,
    period_start,
    period_start + pg_catalog.make_interval(days => order_row.access_days)
  )
  ON CONFLICT (reference) DO NOTHING;

  RETURN EXISTS (
    SELECT 1
    FROM public.developer_api_passes pass
    WHERE pass.reference = p_reference
      AND pass.user_id = order_row.user_id
      AND pass.expires_at = pass.starts_at + pg_catalog.make_interval(days => order_row.access_days)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.activate_developer_api_order(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_developer_api_order(text) TO service_role;

-- Older diagnostic events retained raw ObPay lookup payloads. Preserve their
-- payment reference/status data but remove customer phone numbers at rest.
UPDATE public.payment_events
SET body = regexp_replace(
  body,
  '("phone_number"\s*:\s*")[^"]*(")',
  '\1[redacted]\2',
  'gi'
)
WHERE body ~* '"phone_number"\s*:\s*"[^"]*"';

