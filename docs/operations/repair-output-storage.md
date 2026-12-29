# Repaired ZIP output storage

The code-repair endpoint stores finished ZIPs in a private Supabase Storage bucket.

- Download URLs are signed and expire after 15 minutes.
- Output records and objects expire after 24 hours.
- A private Vault token authenticates the hourly cleanup worker.
- The worker deletes only expired records and objects; failures remain for retry.
- The browser never receives the service-role key or cleanup token.

The storage bucket is private. Only the service-role Edge Functions can upload, sign and delete repair objects.
