-- Weekly summary email scheduler.
-- Before applying this migration, create the private Vault secret using the
-- one-time setup SQL documented in docs/operations/weekly-summary-setup.md.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM vault.secrets
    WHERE name = 'auditflow_weekly_summary_cron_token'
  ) THEN
    RAISE EXCEPTION 'Create the auditflow_weekly_summary_cron_token Vault secret before applying this migration.';
  END IF;
END $$;

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE TABLE IF NOT EXISTS public.weekly_summary_emails (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  week_start date NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, week_start)
);
ALTER TABLE public.weekly_summary_emails ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.get_weekly_summary_cron_token()
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT decrypted_secret
  FROM vault.decrypted_secrets
  WHERE name = 'auditflow_weekly_summary_cron_token'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_weekly_summary_cron_token() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_weekly_summary_cron_token() TO service_role;

DO $$
DECLARE existing_job bigint;
BEGIN
  SELECT jobid INTO existing_job
  FROM cron.job
  WHERE jobname = 'auditflow-weekly-summary';
  IF existing_job IS NOT NULL THEN
    PERFORM cron.unschedule(existing_job);
  END IF;
END $$;

SELECT cron.schedule(
  'auditflow-weekly-summary',
  '0 6 * * 1',
  $job$
    SELECT net.http_post(
      url := 'https://ectjbtxbydmpxciqsfvy.supabase.co/functions/v1/weekly-summary',
      body := '{}'::jsonb,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (
          SELECT decrypted_secret
          FROM vault.decrypted_secrets
          WHERE name = 'auditflow_weekly_summary_cron_token'
          LIMIT 1
        )
      )
    );
  $job$
);
