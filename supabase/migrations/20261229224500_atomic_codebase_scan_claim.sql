-- Atomically claim/reuse one codebase scan per customer and full-hash cache key.
CREATE OR REPLACE FUNCTION public.claim_codebase_audit(
  p_user uuid,
  p_url text,
  p_ip_hash text
)
RETURNS TABLE (
  job_id uuid,
  cached boolean,
  status text,
  preview jsonb,
  unlocked boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_job public.audit_jobs%rowtype;
  v_lock_key bigint;
BEGIN
  IF p_user IS NULL OR coalesce(p_url, '') = '' OR char_length(p_url) > 500 THEN
    RAISE EXCEPTION 'invalid codebase cache key';
  END IF;

  v_lock_key := pg_catalog.hashtextextended(p_user::text || ':' || p_url, 0);
  PERFORM pg_catalog.pg_advisory_xact_lock(v_lock_key);

  SELECT j.* INTO v_job
  FROM public.audit_jobs AS j
  WHERE j.user_id = p_user
    AND j.url = p_url
    AND j.created_at >= pg_catalog.now() - interval '24 hours'
    AND j.status IN ('running','preview_ready','complete')
  ORDER BY j.created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    RETURN QUERY SELECT v_job.id, true, v_job.status, v_job.preview, v_job.unlocked;
    RETURN;
  END IF;

  INSERT INTO public.audit_jobs(user_id,url,status,ip_hash)
  VALUES (p_user,p_url,'running',p_ip_hash)
  RETURNING * INTO v_job;

  RETURN QUERY SELECT v_job.id, false, v_job.status, v_job.preview, v_job.unlocked;
END;
$function$;

REVOKE ALL ON FUNCTION public.claim_codebase_audit(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_codebase_audit(uuid,text,text) TO service_role;
