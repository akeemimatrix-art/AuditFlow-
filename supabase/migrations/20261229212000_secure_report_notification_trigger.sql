-- Protect report-ready email dispatch with a private Vault-backed trigger token.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM vault.secrets
    WHERE name = 'auditflow_report_notification_token'
  ) THEN
    PERFORM vault.create_secret(
      gen_random_uuid()::text || gen_random_uuid()::text,
      'auditflow_report_notification_token',
      'Private authorization token for AuditFlow report-ready email trigger'
    );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.get_report_notification_token()
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT decrypted_secret
  FROM vault.decrypted_secrets
  WHERE name = 'auditflow_report_notification_token'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_report_notification_token() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_report_notification_token() TO service_role;

CREATE OR REPLACE FUNCTION public.notify_report_ready()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  private_token text;
BEGIN
  BEGIN
    SELECT decrypted_secret INTO private_token
    FROM vault.decrypted_secrets
    WHERE name='auditflow_report_notification_token'
    LIMIT 1;

    IF private_token IS NULL OR private_token = '' THEN
      RAISE WARNING 'report email not queued: private trigger token is not configured';
      RETURN NEW;
    END IF;

    PERFORM net.http_post(
      url := 'https://ectjbtxbydmpxciqsfvy.supabase.co/functions/v1/notify-report',
      body := jsonb_build_object('job_id', NEW.job_id),
      headers := jsonb_build_object(
        'Content-Type','application/json',
        'apikey','sb_publishable_NmoeVzn-EFNxLzmZO4Xorg_QWzf2s8b',
        'Authorization','Bearer ' || private_token
      )
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'report email not queued: %', SQLERRM;
  END;
  RETURN NEW;
END
$function$;

REVOKE EXECUTE ON FUNCTION public.notify_report_ready() FROM PUBLIC,anon,authenticated;
