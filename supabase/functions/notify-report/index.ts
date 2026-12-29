import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { isValidReportNotificationToken, shouldSendReportReadyEmail } from "./policy.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const send = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" }
});
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return send({ error: "Use POST." }, 405);

  const base = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !serviceKey) {
    console.error("Report-ready email is not configured. Supabase function settings are missing.");
    return send({ error: "Email delivery is not configured." }, 503);
  }

  const db = createClient(base, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });
  const { data: expectedToken, error: tokenError } = await db.rpc("get_report_notification_token");
  if (tokenError || typeof expectedToken !== "string" || !expectedToken) {
    console.error("Report notification trigger token is not configured.");
    return send({ error: "Report notification is not configured." }, 503);
  }
  const suppliedToken = (req.headers.get("Authorization") || "").replace(/^Bearer\\s+/i, "").trim();
  if (!isValidReportNotificationToken(expectedToken, suppliedToken)) {
    return send({ error: "Not authorized." }, 401);
  }

  const key = Deno.env.get("BREVO_API_KEY");
  const sender = Deno.env.get("BREVO_SENDER");
  if (!key || !sender) {
    console.error("Report-ready email sender settings are missing.");
    return send({ error: "Email delivery is not configured." }, 503);
  }

  const body = await req.json().catch(() => null);
  const jobId = body?.job_id;
  if (typeof jobId !== "string" || !uuid.test(jobId)) return send({ error: "A valid report ID is required." }, 400);

  const { data: report, error: reportError } = await db.from("audit_reports")
    .select("job_id").eq("job_id", jobId).maybeSingle();
  if (reportError) {
    console.error("Report-ready email could not verify the report row:", reportError.message);
    return send({ error: "Could not verify the report." }, 500);
  }
  if (!report) return send({ ok: true, skipped: "report_missing" });

  const { data: job, error: jobError } = await db.from("audit_jobs")
    .select("user_id").eq("id", jobId).maybeSingle();
  if (jobError || !job?.user_id) {
    console.error("Report-ready email could not resolve report owner:", jobError?.message || "owner missing");
    return send({ error: "Could not resolve the report owner." }, 500);
  }

  const { data: found, error: userError } = await db.auth.admin.getUserById(job.user_id);
  const user = found?.user;
  if (userError || !user) return send({ ok: true, skipped: "account_missing" });
  if (!user.email || !shouldSendReportReadyEmail(user.user_metadata)) {
    return send({ ok: true, skipped: "email_opted_out_or_missing" });
  }

  // Reserve by report ID before sending: concurrent trigger calls cannot duplicate emails.
  const { error: claimError } = await db.from("report_emails").insert({ job_id: jobId });
  if (claimError) {
    const { data: existing, error: lookupError } = await db.from("report_emails")
      .select("job_id").eq("job_id", jobId).maybeSingle();
    if (!lookupError && existing) return send({ ok: true, skipped: "already_sent_or_claimed" });
    console.error("Could not reserve report notification:", claimError.message);
    return send({ error: "Could not reserve the report notification." }, 500);
  }

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": key, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({
      sender: { name: "AuditFlow", email: sender },
      to: [{ email: user.email }],
      subject: "Your AuditFlow report is ready",
      textContent: [
        "Your full AuditFlow audit report is ready.",
        "Log in to view your report: https://auditflow-ntx3.onrender.com/",
        "",
        'To stop report-ready emails, turn off "Email me when an audit completes" in Settings.'
      ].join("\n")
    })
  }).catch((error) => {
    console.error("Brevo report-ready request failed:", String(error));
    return null;
  });

  if (!response?.ok) {
    const status = response?.status ?? 0;
    console.error("Brevo rejected report-ready email. HTTP status:", status);
    await db.from("report_emails").delete().eq("job_id", jobId);
    return send({ error: "The report email could not be delivered." }, 502);
  }

  return send({ ok: true });
});
