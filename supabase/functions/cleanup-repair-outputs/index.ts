import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const send = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
});

function timingSafeEqual(expected: string, supplied: string): boolean {
  if (!expected || !supplied || expected.length !== supplied.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ supplied.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return send({ error: "Use POST." }, 405);

  const base = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !serviceKey) return send({ error: "Cleanup service is not configured." }, 503);

  const db = createClient(base, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });

  const supplied = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const { data: expected, error: tokenError } = await db.rpc("get_repair_cleanup_token");
  if (tokenError || typeof expected !== "string" || !expected) {
    console.error("Repair output cleanup token unavailable:", tokenError?.message || "no token");
    return send({ error: "Cleanup authentication is not configured." }, 503);
  }
  if (!timingSafeEqual(expected, supplied)) return send({ error: "Not authorized." }, 401);

  const now = new Date().toISOString();
  const { data: expired, error: queryError } = await db.from("repair_outputs")
    .select("id, object_path")
    .lte("expires_at", now)
    .order("expires_at", { ascending: true })
    .limit(500);

  if (queryError) {
    console.error("Could not list expired repair outputs:", queryError.message);
    return send({ error: "Could not list expired outputs." }, 500);
  }
  if (!expired?.length) return send({ ok: true, removed: 0, checked_at: now });

  const objectPaths = expired.map(item => item.object_path).filter((path): path is string => typeof path === "string" && path.length > 0);
  if (objectPaths.length) {
    const { error: storageError } = await db.storage.from("repair-outputs").remove(objectPaths);
    if (storageError) {
      console.error("Could not remove expired repair ZIP objects:", storageError.message);
      return send({ error: "Storage cleanup failed; expired records were retained for retry." }, 502);
    }
  }

  const ids = expired.map(item => item.id);
  const { error: deleteError } = await db.from("repair_outputs").delete().in("id", ids);
  if (deleteError) {
    console.error("Could not remove expired repair output records:", deleteError.message);
    return send({ error: "Object cleanup completed but expired records could not be removed." }, 502);
  }

  return send({ ok: true, removed: ids.length, checked_at: now });
});
