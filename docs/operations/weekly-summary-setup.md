# Weekly summary email setup

The weekly summary worker is implemented and tested. Its database foundation can be deployed independently; the schedule must remain disabled until the Brevo sender credentials are configured.

## 1. Configure the mail provider

In Supabase Dashboard → Project Settings → Edge Functions → Secrets, configure:

- \`BREVO_API_KEY\`
- \`BREVO_SENDER\`

Do not commit these values or paste them into GitHub.

## 2. Apply the private worker foundation

Apply:

\`supabase/migrations/20261229213000_weekly_summary_worker_foundation.sql\`

This creates the per-user/per-week delivery table, creates a random private token directly inside Supabase Vault, and adds a service-role-only token lookup function. The token value is not returned by the migration.

The Edge Function uses the token only to authenticate the scheduler. A request with a wrong or missing token is rejected before any account or email lookup.

## 3. Deploy the worker

Deploy \`supabase/functions/weekly-summary\`. The worker is already committed and CI-tested.

Until Brevo secrets are present, a valid scheduler token receives HTTP 503 and no email is attempted.

## 4. Activate the Monday schedule only after verifying mail delivery configuration

After both Brevo secrets are configured and a controlled test email succeeds, apply:

\`supabase/migrations/20261229213500_weekly_summary_scheduler.sql\`

This schedules the worker for Monday 06:00 UTC (09:00 Kampala when the cron timezone is UTC). The request includes the public Supabase gateway key and the separate private Vault token.

## Delivery safeguards

- Only accounts with \`weekly_reports = true\` receive a summary.
- Accounts with no audit activity in the last seven days are skipped.
- A unique \`(user_id, week_start)\` key prevents duplicate weekly messages.
- Failed provider sends release the claim so a later retry can send it.
- The endpoint requires the private Vault token; it is not an open email-sending endpoint.
- The schedule is intentionally not activated while the sender credentials are missing.
