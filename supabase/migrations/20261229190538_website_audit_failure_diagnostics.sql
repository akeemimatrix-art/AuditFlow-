-- Store safe, customer-readable diagnostics for failed website audits.
-- audit_jobs is protected by the existing own_jobs SELECT policy; these values
-- are safe summaries only and must never contain raw provider bodies or secrets.
ALTER TABLE public.audit_jobs
  ADD COLUMN IF NOT EXISTS failure_stage text,
  ADD COLUMN IF NOT EXISTS failure_code text,
  ADD COLUMN IF NOT EXISTS failure_message text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'audit_jobs_failure_diagnostics_length'
      AND conrelid = 'public.audit_jobs'::regclass
  ) THEN
    ALTER TABLE public.audit_jobs
      ADD CONSTRAINT audit_jobs_failure_diagnostics_length
      CHECK (
        (failure_stage IS NULL OR char_length(failure_stage) <= 80)
        AND (failure_code IS NULL OR char_length(failure_code) <= 80)
        AND (failure_message IS NULL OR char_length(failure_message) <= 500)
      );
  END IF;
END $$;

COMMENT ON COLUMN public.audit_jobs.failure_stage IS 'Safe processing stage where a website audit failed; null for successful jobs.';
COMMENT ON COLUMN public.audit_jobs.failure_code IS 'Stable diagnostic code for failed website audit jobs; never contains provider secrets.';
COMMENT ON COLUMN public.audit_jobs.failure_message IS 'Safe, customer-readable explanation of a website audit failure; excludes raw provider responses and credentials.';

