-- Fix ambiguous job_id in the queue claim function and send the public
-- Supabase project key on cron requests alongside the private worker token.

CREATE OR REPLACE FUNCTION public.claim_next_codebase_scan()
RETURNS TABLE(
  job_id uuid,
  user_id uuid,
  cache_key text,
  original_name text,
  is_zip boolean,
  object_path text,
  attempts integer,
  lock_token uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_failed_ids uuid[];
BEGIN
  WITH exhausted AS (
    UPDATE public.codebase_scan_queue q
    SET status='failed',
        lock_token=NULL,
        locked_at=NULL,
        last_error='The background scan exceeded its retry limit.',
        updated_at=pg_catalog.now(),
        processed_at=pg_catalog.now()
    WHERE q.status='processing'
      AND q.locked_at < pg_catalog.now() - interval '5 minutes'
      AND q.attempts >= q.max_attempts
    RETURNING q.job_id
  )
  SELECT pg_catalog.array_agg(exhausted.job_id)
  INTO v_failed_ids
  FROM exhausted;

  IF v_failed_ids IS NOT NULL THEN
    UPDATE public.audit_jobs j
    SET status='failed',
        status_at=pg_catalog.now(),
        failure_stage='Codebase background worker',
        failure_code='CODEBASE_RETRIES_EXHAUSTED',
        failure_message='The background codebase scan could not finish after multiple attempts.'
    WHERE j.id = ANY(v_failed_ids);
  END IF;

  RETURN QUERY
  WITH candidate AS (
    SELECT q.job_id
    FROM public.codebase_scan_queue q
    WHERE (
      q.status='queued'
      AND q.available_at <= pg_catalog.now()
    ) OR (
      q.status='processing'
      AND q.locked_at < pg_catalog.now() - interval '5 minutes'
      AND q.attempts < q.max_attempts
    )
    ORDER BY q.available_at,q.created_at
    LIMIT 1
    FOR UPDATE SKIP LOCKED
  ),
  claimed AS (
    UPDATE public.codebase_scan_queue q
    SET status='processing',
        attempts=q.attempts+1,
        locked_at=pg_catalog.now(),
        lock_token=pg_catalog.gen_random_uuid(),
        updated_at=pg_catalog.now()
    FROM candidate c
    WHERE q.job_id=c.job_id
    RETURNING q.job_id,q.user_id,q.cache_key,q.original_name,q.is_zip,
              q.object_path,q.attempts,q.lock_token
  )
  SELECT * FROM claimed;
END;
$function$;

REVOKE ALL ON FUNCTION public.claim_next_codebase_scan() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_next_codebase_scan() TO service_role;

DO $$
DECLARE existing_job bigint;
BEGIN
  SELECT jobid INTO existing_job
  FROM cron.job
  WHERE jobname='auditflow-codebase-worker';

  IF existing_job IS NOT NULL THEN
    PERFORM cron.unschedule(existing_job);
  END IF;
END $$;

SELECT cron.schedule(
  'auditflow-codebase-worker',
  '* * * * *',
  $job$
    SELECT net.http_post(
      url := 'https://ectjbtxbydmpxciqsfvy.supabase.co/functions/v1/process-codebase-queue',
      body := '{}'::jsonb,
      headers := jsonb_build_object(
        'Content-Type','application/json',
        'apikey','sb_publishable_NmoeVzn-EFNxLzmZO4Xorg_QWzf2s8b',
        'Authorization','Bearer ' || (
          SELECT decrypted_secret
          FROM vault.decrypted_secrets
          WHERE name='auditflow_codebase_worker_token'
          LIMIT 1
        )
      )
    );
  $job$
);
