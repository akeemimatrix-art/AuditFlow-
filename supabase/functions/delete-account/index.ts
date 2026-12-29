import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { hasExplicitAccountDeletionConfirmation } from "./guard.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const send = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" }
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return send({ error: "Use POST." }, 405);

  const base = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !serviceKey) return send({ error: "Account deletion is temporarily unavailable. Please contact support." }, 503);

  const authorization = req.headers.get("Authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!token) return send({ error: "Log in again before deleting your account." }, 401);

  const db = createClient(base, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });

  const { data: authData, error: authError } = await db.auth.getUser(token);
  const user = authData?.user;
  if (authError || !user) return send({ error: "Your sign-in has expired. Log in again, then retry." }, 401);

  const body = await req.json().catch(() => null);
  if (!hasExplicitAccountDeletionConfirmation(body)) {
    return send({ error: "Explicit confirmation is required. Type DELETE MY ACCOUNT in the confirmation prompt." }, 400);
  }

  // Supabase's auth.users -> profiles foreign key is ON DELETE CASCADE.
  // audit_jobs then cascades to audit_raw, audit_reports and report_emails;
  // profile-owned credit, payment and preview rows cascade as well.
  const { error: deleteError } = await db.auth.admin.deleteUser(user.id);
  if (deleteError) {
    console.error("Account deletion failed for authenticated user:", deleteError.message);
    return send({ error: "We could not delete your account. No success was reported; please contact support if this keeps happening." }, 500);
  }

  return send({ ok: true, message: "Your AuditFlow account and associated account data have been deleted." });
});
