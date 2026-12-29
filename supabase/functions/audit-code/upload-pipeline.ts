export type CodebaseUploadInput = {
  jobId: string;
  userId: string;
  cacheKey: string;
  originalName: string;
  isZip: boolean;
  objectPath: string;
  bytes: Uint8Array;
};

export type CodebaseUploadDependencies = {
  insertQueue: (row: {
    job_id: string;
    user_id: string;
    cache_key: string;
    original_name: string;
    is_zip: boolean;
    object_path: string;
    status: "uploading";
  }) => Promise<boolean>;
  upload: (path: string, bytes: Uint8Array, isZip: boolean) => Promise<boolean>;
  activateQueue: (jobId: string) => Promise<boolean>;
  remove: (path: string) => Promise<boolean>;
  markFailed: (jobId: string, message: string, objectRemoved: boolean) => Promise<void>;
};

export type CodebaseUploadResult =
  | { ok: true }
  | { ok: false; code: string; message: string };

async function safelyRemove(path: string, deps: CodebaseUploadDependencies): Promise<boolean> {
  try {
    return await deps.remove(path);
  } catch {
    return false;
  }
}

async function safelyMarkFailed(
  input: CodebaseUploadInput,
  message: string,
  objectRemoved: boolean,
  deps: CodebaseUploadDependencies
): Promise<void> {
  try {
    await deps.markFailed(input.jobId, message, objectRemoved);
  } catch {
    // The stale-upload recovery worker will close a row if this update is unavailable.
  }
}

/**
 * Persists an upload and only exposes it to the worker after the private object
 * has been stored. The injected adapter keeps this exact sequence testable.
 */
export async function persistCodebaseUpload(
  input: CodebaseUploadInput,
  deps: CodebaseUploadDependencies
): Promise<CodebaseUploadResult> {
  let inserted = false;
  try {
    inserted = await deps.insertQueue({
      job_id: input.jobId,
      user_id: input.userId,
      cache_key: input.cacheKey,
      original_name: input.originalName,
      is_zip: input.isZip,
      object_path: input.objectPath,
      status: "uploading"
    });
  } catch {
    inserted = false;
  }

  if (!inserted) {
    return {
      ok: false,
      code: "CODEBASE_QUEUE_INSERT_FAILED",
      message: "Could not queue the project scan. Please retry."
    };
  }

  let uploaded = false;
  try {
    uploaded = await deps.upload(input.objectPath, input.bytes, input.isZip);
  } catch {
    uploaded = false;
  }

  if (!uploaded) {
    const removed = await safelyRemove(input.objectPath, deps);
    await safelyMarkFailed(
      input,
      "The private source upload could not be stored.",
      removed,
      deps
    );
    return {
      ok: false,
      code: "CODEBASE_INPUT_STORAGE_FAILED",
      message: "Could not store the project upload securely. Please retry."
    };
  }

  let activated = false;
  try {
    activated = await deps.activateQueue(input.jobId);
  } catch {
    activated = false;
  }

  if (!activated) {
    const removed = await safelyRemove(input.objectPath, deps);
    await safelyMarkFailed(
      input,
      "The stored upload could not be moved into the queue.",
      removed,
      deps
    );
    return {
      ok: false,
      code: "CODEBASE_QUEUE_ACTIVATION_FAILED",
      message: "Could not start the background project scan. Please retry."
    };
  }

  return { ok: true };
}
