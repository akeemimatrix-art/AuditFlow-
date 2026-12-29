-- Allow a signed-in customer to view only their own monthly repair allowance.
CREATE OR REPLACE FUNCTION public.get_my_repair_plan_usage()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user uuid;
BEGIN
  v_user := auth.uid();
  IF v_user IS NULL THEN
    RETURN jsonb_build_object('plan','free','active',false,'quota',0,'used',0,'remaining',0,'period_start',NULL);
  END IF;
  RETURN public.get_repair_plan_usage(v_user);
END;
$function$;

REVOKE ALL ON FUNCTION public.get_my_repair_plan_usage() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_repair_plan_usage() TO authenticated;

