import { scanCodebaseBytes, type CodebaseScanResult } from "../audit-code/codebase-scanner.ts";

export type CodebaseWorkerJob = {
  job_id: string;
  cache_key: string;
  original_name: string;
  is_zip: boolean;
  object_path: string | null;
  lock_token: string | null;
};

export type CodebaseWorkerDependencies = {
  download: (path: string) => Promise<Uint8Array>;
  complete: (job: CodebaseWorkerJob, result: CodebaseScanResult) => Promise<boolean>;
  fail: (
    job: CodebaseWorkerJob,
    message: string,
    retryable: boolean
  ) => Promise<{ status?: string } | null>;
  remove: (path: string) => Promise<boolean>;
  clearObjectPath: (jobId: string, status: "complete" | "failed", path: string) => Promise<void>;
  onError?: (stage: string, message: string) => void;
};

export type CodebaseWorkerResponse = {
  status: number;
  body: Record<string, unknown>;
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown codebase worker error";
}

async function cleanupInput(
  job: CodebaseWorkerJob,
  status: "complete" | "failed",
  deps: CodebaseWorkerDependencies
): Promise<void> {
  if (!job.object_path) return;
  try {
    const removed = await deps.remove(job.object_path);
    if (removed) {
      await deps.clearObjectPath(job.job_id, status, job.object_path);
    }
  } catch (error) {
    deps.onError?.("cleanup " + status + " input", errorMessage(error));
  }
}

/**
 * Processes one claimed queue lease. Storage, RPC and persistence adapters are
 * injected so tests can exercise the same worker path without production data.
 */
export async function processCodebaseWorkerJob(
  job: CodebaseWorkerJob,
  deps: CodebaseWorkerDependencies
): Promise<CodebaseWorkerResponse> {
  let stage = "download input";

  try {
    if (!job.object_path || typeof job.lock_token !== "string" || !job.lock_token) {
      throw new Error("Queued codebase scan has no valid storage path or lease.");
    }

    const bytes = await deps.download(job.object_path);

    stage = "scan uploaded project";
    const result = await scanCodebaseBytes(
      bytes,
      job.is_zip === true,
      String(job.original_name || "upload"),
      String(job.cache_key || "")
    );

    stage = "save scan findings";
    const completed = await deps.complete(job, result);
    if (!completed) {
      throw new Error("The scan result could not be committed: job lease was lost.");
    }

    await cleanupInput(job, "complete", deps);

    return {
      status: 200,
      body: {
        ok: true,
        processed: 1,
        job_id: job.job_id,
        status: "preview_ready",
        findings: result.findings.length
      }
    };
  } catch (error) {
    const message = errorMessage(error);
    deps.onError?.(stage, message);

    // Download and persistence failures can be retried. Scanner errors usually
    // indicate invalid or unsafe input, so they are terminal for this upload.
    const retryable = stage !== "scan uploaded project";
    let failure: { status?: string } | null;

    try {
      failure = await deps.fail(job, message, retryable);
    } catch (failureError) {
      deps.onError?.("save failure state", errorMessage(failureError));
      return {
        status: 500,
        body: { error: "The scan failed and its retry state could not be saved." }
      };
    }

    if (failure?.status === "failed") {
      await cleanupInput(job, "failed", deps);
    }

    return {
      status: 200,
      body: {
        ok: false,
        processed: 1,
        job_id: job.job_id,
        retry: failure?.status === "queued",
        status: failure?.status || "unknown"
      }
    };
  }
}
