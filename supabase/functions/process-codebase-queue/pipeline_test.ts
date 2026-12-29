import { persistCodebaseUpload } from "../audit-code/upload-pipeline.ts";
import { classifyUnlockJob, reuseCachedAuditPreview } from "../_shared/audit-lifecycle.ts";
import { processCodebaseWorkerJob, type CodebaseWorkerDependencies, type CodebaseWorkerJob } from "./pipeline.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function fixtureAdapters(bytes: Uint8Array) {
  const storage = new Map<string, Uint8Array>();
  const queue: { status: string; object_path: string | null } = {
    status: "absent",
    object_path: null
  };
  const audit: {
    id: string;
    user_id: string;
    status: string;
    unlocked: boolean;
    preview: Record<string, unknown> | null;
    findings: unknown[];
  } = {
    id: "synthetic-job",
    user_id: "synthetic-user",
    status: "running",
    unlocked: false,
    preview: null,
    findings: []
  };

  const input = {
    jobId: audit.id,
    userId: audit.user_id,
    cacheKey: "file:sample.ts (" + "b".repeat(64) + ")",
    originalName: "sample.ts",
    isZip: false,
    objectPath: audit.user_id + "/" + audit.id + "/sample.ts",
    bytes
  };

  return {
    input,
    storage,
    queue,
    audit,
    uploadDeps: {
      insertQueue: async (row: { object_path: string; status: "uploading" }) => {
        queue.status = row.status;
        queue.object_path = row.object_path;
        return true;
      },
      upload: async (path: string, data: Uint8Array) => {
        storage.set(path, data);
        return true;
      },
      activateQueue: async () => {
        queue.status = "queued";
        return true;
      },
      remove: async (path: string) => storage.delete(path),
      markFailed: async (_jobId: string, _message: string, objectRemoved: boolean) => {
        queue.status = "failed";
        if (objectRemoved) queue.object_path = null;
      }
    },
    workerDeps(overrides: Partial<CodebaseWorkerDependencies> = {}): CodebaseWorkerDependencies {
      return {
        download: async (path) => {
          const item = storage.get(path);
          if (!item) throw new Error("Synthetic input object not found.");
          return item;
        },
        complete: async (_job, result) => {
          queue.status = "complete";
          audit.status = "preview_ready";
          audit.preview = result.preview as unknown as Record<string, unknown>;
          audit.findings = result.findings;
          return true;
        },
        fail: async (_job, _message, retryable) => {
          queue.status = retryable ? "queued" : "failed";
          return { status: queue.status };
        },
        remove: async (path) => storage.delete(path),
        clearObjectPath: async (_jobId, status, path) => {
          if (queue.status === status && queue.object_path === path) queue.object_path = null;
        },
        ...overrides
      };
    },
    workerJob(): CodebaseWorkerJob {
      return {
        job_id: audit.id,
        cache_key: input.cacheKey,
        original_name: input.originalName,
        is_zip: input.isZip,
        object_path: input.objectPath,
        lock_token: "synthetic-lock"
      };
    }
  };
}

Deno.test("end-to-end synthetic upload → worker scan → preview → unlock eligibility", async () => {
  const source = new TextEncoder().encode(
    "// TODO: add validation before launch\nconsole.log('synthetic audit fixture');\n"
  );
  const fixture = fixtureAdapters(source);

  const uploaded = await persistCodebaseUpload(fixture.input, fixture.uploadDeps);
  assert(uploaded.ok, "Synthetic upload did not enter the queue.");
  assert(fixture.queue.status === "queued", "Upload was not activated as queued.");
  assert(fixture.storage.has(fixture.input.objectPath), "Private upload object was not stored.");

  const response = await processCodebaseWorkerJob(fixture.workerJob(), fixture.workerDeps());
  assert(response.status === 200, "Worker did not return a successful response.");
  assert(response.body.ok === true && response.body.status === "preview_ready", "Worker did not produce a preview.");
  assert(Number(response.body.findings) > 0, "Real scanner did not identify fixture findings.");
  assert(fixture.audit.status === "preview_ready" && fixture.audit.preview, "Preview was not persisted.");
  assert(fixture.audit.findings.length > 0, "Raw findings were not persisted.");
  assert(!fixture.storage.has(fixture.input.objectPath), "Completed private input was not removed.");
  assert(fixture.queue.object_path === null, "Completed queue row retained its object path.");

  const cachedPreview = reuseCachedAuditPreview({
    id: fixture.audit.id,
    user_id: fixture.audit.user_id,
    status: fixture.audit.status,
    unlocked: false,
    preview: fixture.audit.preview
  }, fixture.audit.user_id);
  assert(cachedPreview?.job_id === fixture.audit.id && cachedPreview.cached === true, "Saved preview could not be retrieved.");
  assert(classifyUnlockJob({
    user_id: fixture.audit.user_id,
    status: fixture.audit.status,
    unlocked: false
  }, fixture.audit.user_id) === "reserve_and_build", "Preview was not eligible for an owner unlock.");

  // Simulate the result of the normal report-unlock transaction without invoking
  // reserve_credit, an AI provider, billing, or email delivery.
  fixture.audit.status = "complete";
  fixture.audit.unlocked = true;
  assert(classifyUnlockJob({
    user_id: fixture.audit.user_id,
    status: fixture.audit.status,
    unlocked: fixture.audit.unlocked
  }, fixture.audit.user_id) === "reuse_saved_report", "Unlocked report was not reusable.");
  const savedReport = reuseCachedAuditPreview({
    id: fixture.audit.id,
    user_id: fixture.audit.user_id,
    status: fixture.audit.status,
    unlocked: true,
    preview: fixture.audit.preview
  }, fixture.audit.user_id);
  assert(savedReport?.unlocked === true && savedReport.cached === true, "Saved unlocked report was not reusable.");
});

Deno.test("transient worker download failure is retried and then completes", async () => {
  const source = new TextEncoder().encode("export const safe = true;\n");
  const fixture = fixtureAdapters(source);
  const uploaded = await persistCodebaseUpload(fixture.input, fixture.uploadDeps);
  assert(uploaded.ok, "Retry fixture upload failed.");

  let attempts = 0;
  const first = await processCodebaseWorkerJob(fixture.workerJob(), fixture.workerDeps({
    download: async () => {
      attempts++;
      throw new Error("Synthetic transient storage timeout.");
    }
  }));
  assert(first.body.retry === true && first.body.status === "queued", "Transient failure was not re-queued.");
  assert(fixture.storage.has(fixture.input.objectPath), "Retryable upload was deleted.");
  assert(fixture.queue.object_path === fixture.input.objectPath, "Retryable object path was cleared.");

  const second = await processCodebaseWorkerJob(fixture.workerJob(), fixture.workerDeps({
    download: async (path) => {
      attempts++;
      const item = fixture.storage.get(path);
      if (!item) throw new Error("Retry input disappeared.");
      return item;
    }
  }));
  assert(attempts === 2, "Retry attempt count is incorrect.");
  assert(second.body.ok === true && fixture.audit.status === "preview_ready", "Retry did not complete the scan.");
  assert(!fixture.storage.has(fixture.input.objectPath), "Successful retry did not remove its input.");
});

Deno.test("invalid ZIP is terminal, never retried, and its private object is cleaned", async () => {
  const fixture = fixtureAdapters(new Uint8Array([0x00, 0x01, 0x02]));
  fixture.input.isZip = true;
  fixture.input.originalName = "invalid.zip";
  fixture.input.cacheKey = "zip:invalid.zip (" + "c".repeat(64) + ")";
  fixture.input.objectPath = "synthetic-user/synthetic-job/invalid.zip";

  const uploaded = await persistCodebaseUpload(fixture.input, fixture.uploadDeps);
  assert(uploaded.ok, "Invalid ZIP fixture should be accepted into the asynchronous worker queue.");
  const response = await processCodebaseWorkerJob(fixture.workerJob(), fixture.workerDeps());

  assert(response.body.ok === false && response.body.status === "failed", "Invalid ZIP was not terminally failed.");
  assert(response.body.retry === false, "Invalid ZIP was incorrectly marked retryable.");
  assert(fixture.queue.status === "failed", "Queue status was not marked failed.");
  assert(!fixture.storage.has(fixture.input.objectPath), "Terminally failed ZIP was not removed.");
  assert(fixture.queue.object_path === null, "Terminally failed queue row retained its object path.");
});

Deno.test("a lost queue lease during report persistence is retried safely", async () => {
  const fixture = fixtureAdapters(new TextEncoder().encode("export const n = 1;\n"));
  const uploaded = await persistCodebaseUpload(fixture.input, fixture.uploadDeps);
  assert(uploaded.ok, "Lease-loss fixture upload failed.");

  const response = await processCodebaseWorkerJob(fixture.workerJob(), fixture.workerDeps({
    complete: async () => false
  }));
  assert(response.body.retry === true && response.body.status === "queued", "Lost lease did not enter retry handling.");
  assert(fixture.storage.has(fixture.input.objectPath), "Retryable save failure deleted its source.");
});
