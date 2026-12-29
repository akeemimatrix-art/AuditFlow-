import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import {
  getUtcWeekStart,
  isValidWeeklySummaryCronRequest,
  shouldReceiveWeeklySummary,
  summarizeWeeklyAuditActivity
} from "./policy.ts";

const send = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
});
const MAX_USERS_PER_RUN = 1000;
const CONCURRENCY = 8;

async function withConcurrency<T>(items: T[], limit: number, worker: (item: T) => Promise<void>) {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      await worker(items[index]);
    }
  });
  await Promise.all(runners);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return send({ error: "Use POST." }, 405);

  const base = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !serviceKey) {
    console.error("Weekly summary service is not configured. Supabase function settings are missing.");
    return send({ error: "Weekly email delivery is not configured." }, 503);
  }

  const db = createClient(base, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });

  const { data: expectedSecret, error: secretError } = await db.rpc("get_weekly_summary_cron_token");
  if (secretError || typeof expectedSecret !== "string" || !expectedSecret) {
    console.error("Weekly summary cron token could not be retrieved:", secretError?.message || "missing token");
    return send({ error: "Weekly summary scheduler is not configured." }, 503);
  }

  const suppliedToken = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!isValidWeeklySummaryCronRequest(expectedSecret, suppliedToken)) {
    return send({ error: "Not authorized." }, 401);
  }

  const mailKey = Deno.env.get("BREVO_API_KEY");
  const sender = Deno.env.get("BREVO_SENDER");
  if (!mailKey || !sender) {
    console.error("Weekly summary sender settings are missing.");
    return send({ error: "Weekly email delivery is not configured." }, 503);
  }

  const now = new Date();
  const since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const weekStart = getUtcWeekStart(now);
  let page = 1;
  let listed = 0;
  const recipients: Array<{ id: string; email: string }> = [];

  while (listed < MAX_USERS_PER_RUN) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 100 });
    if (error) {
      console.error("Could not list users for weekly summaries:", error.message);
      return send({ error: "Could not prepare weekly summaries." }, 500);
    }
    const users = data?.users || [];
    listed += users.length;
    for (const user of users) {
      if (user.email && shouldReceiveWeeklySummary(user.user_metadata)) {
        recipients.push({ id: user.id, email: user.email });
      }
    }
    if (users.length < 100) break;
    page++;
  }

  let sent = 0;
  let skipped = 0;
  let failed = 0;
  await withConcurrency(recipients, CONCURRENCY, async (recipient) => {
    const { data: rows, error: queryError } = await db.from("audit_jobs")
      .select("status")
      .eq("user_id", recipient.id)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(100);
    if (queryError) {
      failed++;
      console.error("Could not load weekly audit activity:", queryError.message);
      return;
    }

    if (!rows?.length) {
      skipped++;
      return;
    }
    const summary = summarizeWeeklyAuditActivity(rows);

    const { error: claimError } = await db.from("weekly_summary_emails")
      .insert({ user_id: recipient.id, week_start: weekStart });
    if (claimError) {
      const { data: existing, error: existingError } = await db.from("weekly_summary_emails")
        .select("user_id").eq("user_id", recipient.id).eq("week_start", weekStart).maybeSingle();
      if (!existingError && existing) {
        skipped++;
        return;
      }
      failed++;
      console.error("Could not reserve weekly email:", claimError.message);
      return;
    }

    const text = [
      "Your AuditFlow weekly summary",
      "",
      "Here is your activity from the last seven days:",
      "Audits started: " + summary.total,
      "Completed: " + summary.completed,
      "Failed: " + summary.failed,
      "Previews ready: " + summary.previewsReady,
      "Still processing: " + summary.inProgress,
      "",
      "Log in to AuditFlow to review your audits and reports:",
      "https://auditflow-ntx3.onrender.com/",
      "",
      'To stop these messages, turn off "Send me a weekly summary" in Settings.'
    ].join("\n");

    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": mailKey, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        sender: { name: "AuditFlow", email: sender },
        to: [{ email: recipient.email }],
        subject: "Your AuditFlow weekly summary",
        textContent: text
      })
    }).catch((error) => {
      console.error("Brevo weekly summary request failed:", String(error));
      return null;
    });

    if (!response?.ok) {
      failed++;
      console.error("Brevo rejected weekly summary. HTTP status:", response?.status ?? 0);
      await db.from("weekly_summary_emails")
        .delete().eq("user_id", recipient.id).eq("week_start", weekStart);
      return;
    }
    sent++;
  });

  return send({
    ok: failed === 0,
    week_start: weekStart,
    users_checked: listed,
    opted_in: recipients.length,
    sent,
    skipped,
    failed,
    truncated: listed >= MAX_USERS_PER_RUN
  }, failed ? 207 : 200);
});
