# Weekly summary email setup

The worker and scheduler are committed, but they are deliberately not activated until the private sender credentials are provisioned.

## 1. Configure the mail provider

In Supabase Dashboard → Project Settings → Edge Functions → Secrets, configure:

- \`BREVO_API_KEY\`
- \`BREVO_SENDER\`

Do not commit these values or paste them into GitHub.

## 2. Create the private scheduler token

Run this once in the Supabase SQL Editor. It creates a random token directly inside Vault; the secret value is not returned by the query:

\`\`\`sql
select vault.create_secret(
  gen_random_uuid()::text || gen_random_uuid()::text,
  'auditflow_weekly_summary_cron_token',
  'Private authorization token for the AuditFlow weekly summary cron job'
);
\`\`\`

The Edge Function obtains the value only through a service-role-only RPC. The cron job reads the same value from Vault to authenticate its scheduled request.

## 3. Apply the scheduler migration and deploy the function

After the secret exists, apply:

\`supabase/migrations/20261229200000_weekly_summary_scheduler.sql\`

Then deploy \`supabase/functions/weekly-summary\`.

The schedule is Monday 06:00 UTC (09:00 Kampala time if the project cron timezone is UTC).

## Delivery safeguards

- Only accounts with \`weekly_reports = true\` receive a summary.
- Accounts with no audit activity in the last seven days are skipped.
- A unique \`(user_id, week_start)\` record prevents duplicate weekly messages.
- Failed provider sends release the claim so a later retry can send it.
- The endpoint requires the private Vault token; it is not an open email-sending endpoint.

The worker returns a configuration error until both Brevo secrets, the Vault token, the database migration and the deployed function are present.
