import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { processCodebaseWorkerJob } from "./pipeline.ts";
import { shouldCleanupCodebaseObject, timingSafeEqual } from "./worker-policy.ts";

const send = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
});

Deno.serve(async (req) => {
  if (req.method !== "POST") return send({ error: "Use POST." }, 405);

  const base = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !serviceKey) return send({ error: "The codebase worker is not configured." }, 503);

  const db = createClient(base, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });

  const supplied = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const { data: expected, error: tokenError } = await db.rpc("get_codebase_worker_token");
  if (tokenError || typeof expected !== "string" || !expected) {
    console.error("Codebase worker token unavailable:", tokenError?.message || "missing token");
    return send({ error: "The codebase worker is not authenticated." }, 503);
  }
  if (!timingSafeEqual(expected, supplied)) return send({ error: "Not authorized." }, 401);

  // Recover uploads where a request died after creating the queue row but before
  // it finished storing the private object. No source content is logged.
  const staleUploadBefore = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { data: staleUploads, error: staleUploadQueryError } = await db.from("codebase_scan_queue")
    .select("job_id,object_path")
    .eq("status", "uploading")
    .lt("created_at", staleUploadBefore)
    .limit(25);
  if (staleUploadQueryError) {
    console.error("Could not inspect stale codebase uploads:", staleUploadQueryError.message);
    return send({ error: "Could not inspect pending uploads." }, 500);
  }

  let uploadsFailed = 0;
  for (const item of staleUploads || []) {
    let objectRemoved = !item.object_path;
    if (item.object_path) {
      const { error: removeError } = await db.storage.from("codebase-inputs").remove([item.object_path]);
      objectRemoved = !removeError;
      if (removeError) console.error("Could not remove stale codebase input:", removeError.message);
    }
    await db.from("codebase_scan_queue").update({
      status: "failed",
      object_path: objectRemoved ? null : item.object_path,
      last_error: "The upload did not finish before the background queue timeout.",
      processed_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }).eq("job_id", item.job_id).eq("status", "uploading");
    await db.from("audit_jobs").update({
      status: "failed",
      status_at: new Date().toISOString(),
      failure_stage: "Codebase upload",
      failure_code: "CODEBASE_UPLOAD_INCOMPLETE",
      failure_message: "The project upload did not finish. Please upload the file again."
    }).eq("id", item.job_id).eq("status", "running");
    uploadsFailed++;
  }

  // Completed and permanently failed inputs are deleted after a short retention
  // window. Retryable queued/processing uploads are never selected for cleanup.
  const cleanupBefore = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  const { data: terminalInputs, error: cleanupQueryError } = await db.from("codebase_scan_queue")
    .select("job_id,object_path,status,processed_at")
    .in("status", ["complete", "failed"])
    .not("object_path", "is", null)
    .lt("processed_at", cleanupBefore)
    .limit(25);
  if (cleanupQueryError) {
    console.error("Could not inspect terminal codebase inputs:", cleanupQueryError.message);
  } else {
    for (const item of terminalInputs || []) {
      if (!shouldCleanupCodebaseObject(item.status, item.object_path, item.processed_at)) continue;
      const { error: removeError } = await db.storage.from("codebase-inputs").remove([item.object_path]);
      if (!removeError) {
        await db.from("codebase_scan_queue").update({ object_path: null, updated_at: new Date().toISOString() })
          .eq("job_id", item.job_id).eq("status", item.status).eq("object_path", item.object_path);
      } else {
        console.error("Could not clean terminal codebase input:", removeError.message);
      }
    }
  }

  const { data: claimed, error: claimError } = await db.rpc("claim_next_codebase_scan");
  if (claimError) {
    console.error("Could not claim codebase scan:", claimError.message);
    return send({ error: "Could not claim a queued codebase scan.", uploads_failed: uploadsFailed }, 500);
  }

  const job = Array.isArray(claimed) ? claimed[0] : claimed;
  if (!job?.job_id) {
    return send({ ok: true, processed: 0, uploads_failed: uploadsFailed });
  }

  const result = await processCodebaseWorkerJob(job, {
    download: async (path) => {
      const { data: download, error } = await db.storage.from("codebase-inputs").download(path);
      if (error || !download) {
        throw new Error("Could not retrieve the stored project upload: " + (error?.message || "object not found"));
      }
      return new Uint8Array(await download.arrayBuffer());
    },
    complete: async (claimedJob, scan) => {
      const { data, error } = await db.rpc("complete_codebase_scan", {
        p_job_id: claimedJob.job_id,
        p_lock_token: claimedJob.lock_token,
        p_preview: scan.preview,
        p_findings: scan.findings
      });
      if (error) throw error;
      return data === true;
    },
    fail: async (claimedJob, message, retryable) => {
      const { data, error } = await db.rpc("fail_codebase_scan", {
        p_job_id: claimedJob.job_id,
        p_lock_token: claimedJob.lock_token,
        p_message: message,
        p_retryable: retryable
      });
      if (error) throw error;
      return data;
    },
    remove: async (path) => {
      const { error } = await db.storage.from("codebase-inputs").remove([path]);
      if (error) console.error("Could not remove codebase input:", error.message);
      return !error;
    },
    clearObjectPath: async (jobId, status, path) => {
      const { error } = await db.from("codebase_scan_queue").update({
        object_path: null,
        updated_at: new Date().toISOString()
      }).eq("job_id", jobId).eq("status", status).eq("object_path", path);
      if (error) console.error("Could not clear removed codebase input path:", error.message);
    },
    onError: (stage, message) => console.error("Codebase worker failed at " + stage + ":", message)
  });

  return send(result.body, result.status);
});
