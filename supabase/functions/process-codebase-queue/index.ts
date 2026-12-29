import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { scanCodebaseBytes } from "../audit-code/codebase-scanner.ts";

const send = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
});

function timingSafeEqual(expected: string, supplied: string): boolean {
  if (!expected || !supplied || expected.length !== supplied.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) {
    difference |= expected.charCodeAt(i) ^ supplied.charCodeAt(i);
  }
  return difference === 0;
}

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
    if (item.object_path) {
      const { error: removeError } = await db.storage.from("codebase-inputs").remove([item.object_path]);
      if (removeError) console.error("Could not remove stale codebase input:", removeError.message);
    }
    await db.from("codebase_scan_queue").update({
      status: "failed",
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

  // Completed input files are deleted after scanning. Retry deletion if a prior
  // storage request failed, without changing the already-saved report.
  const cleanupBefore = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  const { data: completedInputs, error: cleanupQueryError } = await db.from("codebase_scan_queue")
    .select("job_id,object_path")
    .eq("status", "complete")
    .not("object_path", "is", null)
    .lt("processed_at", cleanupBefore)
    .limit(25);
  if (cleanupQueryError) {
    console.error("Could not inspect completed codebase inputs:", cleanupQueryError.message);
  } else {
    for (const item of completedInputs || []) {
      const { error: removeError } = await db.storage.from("codebase-inputs").remove([item.object_path]);
      if (!removeError) {
        await db.from("codebase_scan_queue").update({ object_path: null, updated_at: new Date().toISOString() })
          .eq("job_id", item.job_id).eq("status", "complete");
      } else {
        console.error("Could not clean completed codebase input:", removeError.message);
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

  let stage = "download input";
  try {
    if (!job.object_path || typeof job.lock_token !== "string") {
      throw new Error("Queued codebase scan has no valid storage path or lease.");
    }

    const { data: download, error: downloadError } = await db.storage.from("codebase-inputs").download(job.object_path);
    if (downloadError || !download) {
      throw new Error("Could not retrieve the stored project upload: " + (downloadError?.message || "object not found"));
    }

    stage = "scan uploaded project";
    const bytes = new Uint8Array(await download.arrayBuffer());
    const result = await scanCodebaseBytes(
      bytes,
      job.is_zip === true,
      String(job.original_name || "upload"),
      String(job.cache_key || "")
    );

    stage = "save scan findings";
    const { data: completed, error: completeError } = await db.rpc("complete_codebase_scan", {
      p_job_id: job.job_id,
      p_lock_token: job.lock_token,
      p_preview: result.preview,
      p_findings: result.findings
    });
    if (completeError || completed !== true) {
      throw new Error("The scan result could not be committed: " + (completeError?.message || "job lease was lost"));
    }

    const { error: removeError } = await db.storage.from("codebase-inputs").remove([job.object_path]);
    if (!removeError) {
      await db.from("codebase_scan_queue").update({
        object_path: null,
        updated_at: new Date().toISOString()
      }).eq("job_id", job.job_id).eq("status", "complete");
    } else {
      console.error("Codebase scan completed but the input ZIP could not be deleted:", removeError.message);
    }

    return send({
      ok: true,
      processed: 1,
      job_id: job.job_id,
      status: "preview_ready",
      findings: result.findings.length,
      uploads_failed: uploadsFailed
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown codebase worker error";
    console.error("Codebase worker failed at " + stage + ":", message);

    const retryable = stage !== "scan uploaded project";
    const { data: failure, error: failureError } = await db.rpc("fail_codebase_scan", {
      p_job_id: job.job_id,
      p_lock_token: job.lock_token,
      p_message: message,
      p_retryable: retryable
    });
    if (failureError) {
      console.error("Could not record codebase worker failure:", failureError.message);
      return send({ error: "The scan failed and its retry state could not be saved." }, 500);
    }

    return send({
      ok: false,
      processed: 1,
      job_id: job.job_id,
      retry: failure?.status === "queued",
      status: failure?.status || "unknown",
      uploads_failed: uploadsFailed
    }, 200);
  }
});
