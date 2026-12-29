-- Speed up per-customer codebase scan cache lookups.
CREATE INDEX IF NOT EXISTS audit_jobs_codebase_cache_idx
ON public.audit_jobs (user_id, url, status, created_at DESC)
WHERE url LIKE 'zip:%' OR url LIKE 'file:%';

