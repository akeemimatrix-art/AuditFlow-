-- Raw audit findings and report-email delivery records are server-only.
-- Customers access previews through audit_jobs and full reports through the
-- own_unlocked_reports RLS policy on audit_reports.
ALTER TABLE public.audit_raw ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_emails ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.audit_raw FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.report_emails FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.audit_raw TO service_role;
GRANT ALL ON TABLE public.report_emails TO service_role;
