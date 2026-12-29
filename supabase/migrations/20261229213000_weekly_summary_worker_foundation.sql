-- Secure weekly-summary worker foundation.
-- The scheduler is installed separately after Brevo sender configuration succeeds.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE TABLE IF NOT EXISTS public.weekly_summary_emails (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  week_start date NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, week_start)
);
ALTER TABLE public.weekly_summary_emails ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.weekly_summary_emails FROM PUBLIC,anon,authenticated;
GRANT ALL ON TABLE public.weekly_summary_emails TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM vault.secrets
    WHERE name = 'auditflow_weekly_summary_cron_token'
  ) THEN
    PERFORM vault.create_secret(
      gen_random_uuid()::text || gen_random_uuid()::text,
      'auditflow_weekly_summary_cron_token',
      'Private authorization token for the AuditFlow weekly summary cron job'
    );
  END IF;
END $$;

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

REVOKE ALL ON FUNCTION public.get_weekly_summary_cron_token() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_weekly_summary_cron_token() TO service_role;
