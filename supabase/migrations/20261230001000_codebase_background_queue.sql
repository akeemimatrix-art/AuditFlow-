-- Durable asynchronous codebase scan queue.
-- Uploads are private, jobs are leased with retry support, and the worker is
-- invoked by pg_cron/pg_net using a token stored only in Supabase Vault.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

INSERT INTO storage.buckets(id,name,public,file_size_limit)
VALUES ('codebase-inputs','codebase-inputs',false,52428800)
ON CONFLICT (id) DO UPDATE
SET public=false,file_size_limit=52428800;

CREATE TABLE IF NOT EXISTS public.codebase_scan_queue (
  job_id uuid PRIMARY KEY REFERENCES public.audit_jobs(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cache_key text NOT NULL,
  original_name text NOT NULL,
  is_zip boolean NOT NULL,
  object_path text UNIQUE,
  status text NOT NULL DEFAULT 'uploading'
    CHECK (status IN ('uploading','queued','processing','complete','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 5),
  available_at timestamptz NOT NULL DEFAULT now(),
  locked_at timestamptz,
  lock_token uuid,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

CREATE INDEX IF NOT EXISTS codebase_scan_queue_ready_idx
  ON public.codebase_scan_queue(status, available_at, created_at)
  WHERE status IN ('queued','processing');

CREATE INDEX IF NOT EXISTS codebase_scan_queue_user_idx
  ON public.codebase_scan_queue(user_id, created_at DESC);

ALTER TABLE public.codebase_scan_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.codebase_scan_queue FROM PUBLIC,anon,authenticated;
GRANT ALL ON TABLE public.codebase_scan_queue TO service_role;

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
  SELECT pg_catalog.array_agg(job_id) INTO v_failed_ids FROM exhausted;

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

CREATE OR REPLACE FUNCTION public.complete_codebase_scan(
  p_job_id uuid,
  p_lock_token uuid,
  p_preview jsonb,
  p_findings jsonb
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_queue public.codebase_scan_queue%rowtype;
BEGIN
  SELECT * INTO v_queue
  FROM public.codebase_scan_queue q
  WHERE q.job_id=p_job_id
    AND q.status='processing'
    AND q.lock_token=p_lock_token
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  INSERT INTO public.audit_raw(job_id,findings)
  VALUES (p_job_id,coalesce(p_findings,'[]'::jsonb))
  ON CONFLICT (job_id) DO UPDATE SET findings=excluded.findings;

  UPDATE public.audit_jobs
  SET status='preview_ready',
      preview=p_preview,
      status_at=pg_catalog.now(),
      failure_stage=NULL,
      failure_code=NULL,
      failure_message=NULL
  WHERE id=p_job_id AND status='running';

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  UPDATE public.codebase_scan_queue
  SET status='complete',
      lock_token=NULL,
      locked_at=NULL,
      last_error=NULL,
      processed_at=pg_catalog.now(),
      updated_at=pg_catalog.now()
  WHERE job_id=p_job_id;

  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fail_codebase_scan(
  p_job_id uuid,
  p_lock_token uuid,
  p_message text,
  p_retryable boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_queue public.codebase_scan_queue%rowtype;
  v_terminal boolean;
  v_message text;
BEGIN
  SELECT * INTO v_queue
  FROM public.codebase_scan_queue q
  WHERE q.job_id=p_job_id
    AND q.status='processing'
    AND q.lock_token=p_lock_token
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('updated',false,'reason','lease_lost');
  END IF;

  v_message := left(regexp_replace(coalesce(p_message,'Background codebase scan failed.'),'[[:cntrl:]]','','g'),500);
  v_terminal := NOT coalesce(p_retryable,true) OR v_queue.attempts >= v_queue.max_attempts;

  IF v_terminal THEN
    UPDATE public.codebase_scan_queue
    SET status='failed',
        lock_token=NULL,
        locked_at=NULL,
        last_error=v_message,
        processed_at=pg_catalog.now(),
        updated_at=pg_catalog.now()
    WHERE job_id=p_job_id;

    UPDATE public.audit_jobs
    SET status='failed',
        status_at=pg_catalog.now(),
        failure_stage='Codebase background worker',
        failure_code=CASE WHEN p_retryable THEN 'CODEBASE_RETRIES_EXHAUSTED' ELSE 'CODEBASE_SCAN_REJECTED' END,
        failure_message=v_message
    WHERE id=p_job_id;

    RETURN jsonb_build_object('updated',true,'status','failed');
  END IF;

  UPDATE public.codebase_scan_queue
  SET status='queued',
      available_at=pg_catalog.now() + pg_catalog.make_interval(mins => least(10, v_queue.attempts * 2)),
      lock_token=NULL,
      locked_at=NULL,
      last_error=v_message,
      updated_at=pg_catalog.now()
  WHERE job_id=p_job_id;

  RETURN jsonb_build_object('updated',true,'status','queued','attempts',v_queue.attempts);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_codebase_worker_token()
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT decrypted_secret
  FROM vault.decrypted_secrets
  WHERE name='auditflow_codebase_worker_token'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.claim_next_codebase_scan() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.complete_codebase_scan(uuid,uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.fail_codebase_scan(uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.get_codebase_worker_token() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_next_codebase_scan() TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_codebase_scan(uuid,uuid,jsonb,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.fail_codebase_scan(uuid,uuid,text,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_codebase_worker_token() TO service_role;

DO $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM vault.secrets WHERE name='auditflow_codebase_worker_token') THEN
    PERFORM vault.create_secret(
      pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text,
      'auditflow_codebase_worker_token',
      'Private authorization token for AuditFlow background codebase scan worker',
      NULL
    );
  END IF;
END $$;

DO $$
DECLARE existing_job bigint;
BEGIN
  SELECT jobid INTO existing_job FROM cron.job WHERE jobname='auditflow-codebase-worker';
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
