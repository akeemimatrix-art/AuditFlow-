-- Auto-fix included usage is explicitly a calendar-month allowance.
-- An early renewal may move plan_started forward; it must not move the current
-- month's repair usage window into the future.

CREATE OR REPLACE FUNCTION public.get_repair_plan_usage(p_user uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_profile public.profiles%rowtype;
  v_active boolean := false;
  v_quota integer := 0;
  v_used integer := 0;
  v_period_start timestamptz;
BEGIN
  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = p_user;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'plan','free','active',false,'quota',0,'used',0,'remaining',0,'period_start',NULL
    );
  END IF;

  v_active := v_profile.plan IN ('plus','pro')
    AND v_profile.plan_until IS NOT NULL
    AND v_profile.plan_until > pg_catalog.now();

  IF v_active THEN
    v_quota := CASE v_profile.plan WHEN 'plus' THEN 3 WHEN 'pro' THEN 15 ELSE 0 END;
    v_period_start := pg_catalog.date_trunc('month', pg_catalog.now());

    SELECT count(*)::integer INTO v_used
    FROM public.repair_plan_usage
    WHERE user_id = p_user
      AND period_start = v_period_start
      AND refunded_at IS NULL;
  END IF;

  RETURN jsonb_build_object(
    'plan', CASE WHEN v_active THEN v_profile.plan ELSE 'free' END,
    'active', v_active,
    'quota', v_quota,
    'used', v_used,
    'remaining', GREATEST(v_quota - v_used, 0),
    'period_start', v_period_start
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.reserve_repair_plan_allowance(p_user uuid, p_ref text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_profile public.profiles%rowtype;
  v_quota integer := 0;
  v_used integer := 0;
  v_period_start timestamptz;
  v_existing public.repair_plan_usage%rowtype;
BEGIN
  IF p_user IS NULL OR coalesce(p_ref, '') = '' THEN
    RETURN false;
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = p_user
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.credit_ledger
    WHERE user_id = p_user
      AND payment_ref = p_ref
      AND reason = 'reserve'
  ) THEN
    RETURN false;
  END IF;

  SELECT * INTO v_existing
  FROM public.repair_plan_usage
  WHERE user_id = p_user
    AND request_ref = p_ref
  FOR UPDATE;

  IF FOUND THEN
    RETURN v_existing.refunded_at IS NULL;
  END IF;

  IF v_profile.plan_until IS NULL
     OR v_profile.plan_until <= pg_catalog.now()
     OR v_profile.plan NOT IN ('plus','pro') THEN
    RETURN false;
  END IF;

  v_quota := CASE v_profile.plan WHEN 'plus' THEN 3 WHEN 'pro' THEN 15 ELSE 0 END;
  IF v_quota <= 0 THEN
    RETURN false;
  END IF;

  v_period_start := pg_catalog.date_trunc('month', pg_catalog.now());

  SELECT count(*)::integer INTO v_used
  FROM public.repair_plan_usage
  WHERE user_id = p_user
    AND period_start = v_period_start
    AND refunded_at IS NULL;

  IF v_used >= v_quota THEN
    RETURN false;
  END IF;

  INSERT INTO public.repair_plan_usage(user_id, request_ref, plan, period_start)
  VALUES (p_user, p_ref, v_profile.plan, v_period_start)
  ON CONFLICT (request_ref) DO NOTHING;

  IF NOT FOUND THEN
    SELECT * INTO v_existing
    FROM public.repair_plan_usage
    WHERE user_id = p_user
      AND request_ref = p_ref;
    RETURN FOUND AND v_existing.refunded_at IS NULL;
  END IF;

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_repair_plan_usage(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reserve_repair_plan_allowance(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_repair_plan_usage(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.reserve_repair_plan_allowance(uuid,text) TO service_role;

