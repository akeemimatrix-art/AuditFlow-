-- Private temporary storage for repaired ZIPs.
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('repair-outputs', 'repair-outputs', false, 104857600, ARRAY['application/zip']::text[])
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 104857600,
    allowed_mime_types = ARRAY['application/zip']::text[];

CREATE TABLE IF NOT EXISTS public.repair_outputs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  idempotency_ref text NOT NULL UNIQUE,
  bucket_id text NOT NULL DEFAULT 'repair-outputs' CHECK (bucket_id = 'repair-outputs'),
  object_path text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready')),
  fix_count integer NOT NULL CHECK (fix_count > 0 AND fix_count <= 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours')
);
CREATE INDEX IF NOT EXISTS repair_outputs_expiry_idx ON public.repair_outputs(expires_at);
CREATE INDEX IF NOT EXISTS repair_outputs_user_idx ON public.repair_outputs(user_id, created_at DESC);

ALTER TABLE public.repair_outputs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.repair_outputs FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.repair_outputs TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'auditflow_repair_cleanup_token') THEN
    PERFORM vault.create_secret(
      pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text,
      'auditflow_repair_cleanup_token',
      'Private authorization token for the AuditFlow repaired ZIP cleanup worker',
      NULL
    );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.get_repair_cleanup_token()
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT decrypted_secret
  FROM vault.decrypted_secrets
  WHERE name = 'auditflow_repair_cleanup_token'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_repair_cleanup_token() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_repair_cleanup_token() TO service_role;

DO $$
DECLARE existing_job bigint;
BEGIN
  SELECT jobid INTO existing_job
  FROM cron.job
  WHERE jobname = 'auditflow-cleanup-repair-outputs';
  IF existing_job IS NOT NULL THEN
    PERFORM cron.unschedule(existing_job);
  END IF;
END $$;

SELECT cron.schedule(
  'auditflow-cleanup-repair-outputs',
  '5 * * * *',
  $job$
    SELECT net.http_post(
      url := 'https://ectjbtxbydmpxciqsfvy.supabase.co/functions/v1/cleanup-repair-outputs',
      body := '{}'::jsonb,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (
          SELECT decrypted_secret
          FROM vault.decrypted_secrets
          WHERE name = 'auditflow_repair_cleanup_token'
          LIMIT 1
        )
      )
    );
  $job$
);

