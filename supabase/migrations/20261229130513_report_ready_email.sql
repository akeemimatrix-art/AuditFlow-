-- Report-ready email notification hook.
-- The Edge Function performs an idempotent email claim per report.
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE TABLE IF NOT EXISTS public.report_emails (
  job_id uuid PRIMARY KEY REFERENCES public.audit_jobs ON DELETE CASCADE,
  sent_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.report_emails ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.notify_report_ready()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  BEGIN
    PERFORM net.http_post(
      url := 'https://ectjbtxbydmpxciqsfvy.supabase.co/functions/v1/notify-report',
      body := jsonb_build_object('job_id', NEW.job_id),
      headers := '{"Content-Type":"application/json"}'::jsonb
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'report email not queued: %', SQLERRM;
  END;
  RETURN NEW;
END
$$;

REVOKE EXECUTE ON FUNCTION public.notify_report_ready() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS notify_report_ready ON public.audit_reports;
CREATE TRIGGER notify_report_ready
AFTER INSERT ON public.audit_reports
FOR EACH ROW EXECUTE FUNCTION public.notify_report_ready();
