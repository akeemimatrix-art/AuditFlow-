-- Activate weekly summaries only after BREVO_API_KEY and BREVO_SENDER
-- have been configured and a controlled email test has succeeded.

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
        'apikey', 'sb_publishable_NmoeVzn-EFNxLzmZO4Xorg_QWzf2s8b',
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
