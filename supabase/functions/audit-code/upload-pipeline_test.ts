import { persistCodebaseUpload } from "./upload-pipeline.ts";

const input = {
  jobId: "synthetic-job",
  userId: "synthetic-user",
  cacheKey: "file:sample.ts (" + "a".repeat(64) + ")",
  originalName: "sample.ts",
  isZip: false,
  objectPath: "synthetic-user/synthetic-job/sample.ts",
  bytes: new TextEncoder().encode("export const answer = 42;")
};

Deno.test("upload pipeline stores the private object before queue activation", async () => {
  const events: string[] = [];
  const result = await persistCodebaseUpload(input, {
    insertQueue: async (row) => {
      events.push("insert:" + row.status);
      return true;
    },
    upload: async (path, bytes, isZip) => {
      events.push("upload:" + path + ":" + bytes.length + ":" + isZip);
      return true;
    },
    activateQueue: async () => {
      events.push("activate");
      return true;
    },
    remove: async () => {
      events.push("remove");
      return true;
    },
    markFailed: async () => {
      events.push("failed");
    }
  });

  if (!result.ok) throw new Error("Valid upload was rejected.");
  if (events.join(",") !== "insert:uploading,upload:" + input.objectPath + ":" + input.bytes.length + ":false,activate") {
    throw new Error("Upload sequence was not insert → store → activate: " + events.join(","));
  }
});

Deno.test("upload-storage failure marks the queue terminal and attempts object cleanup", async () => {
  let removed = false;
  let failedPathWasCleared = false;
  const result = await persistCodebaseUpload(input, {
    insertQueue: async () => true,
    upload: async () => false,
    activateQueue: async () => {
      throw new Error("Activation must not run after a failed upload.");
    },
    remove: async () => {
      removed = true;
      return true;
    },
    markFailed: async (_jobId, _message, objectRemoved) => {
      failedPathWasCleared = objectRemoved;
    }
  });

  if (result.ok || result.code !== "CODEBASE_INPUT_STORAGE_FAILED") throw new Error("Storage failure was not reported.");
  if (!removed || !failedPathWasCleared) throw new Error("Failed upload object was not cleaned up.");
});

Deno.test("queue activation failure removes the private object and marks the row failed", async () => {
  let removed = false;
  let failureRecorded = false;
  const result = await persistCodebaseUpload(input, {
    insertQueue: async () => true,
    upload: async () => true,
    activateQueue: async () => false,
    remove: async () => {
      removed = true;
      return true;
    },
    markFailed: async (jobId, message, objectRemoved) => {
      failureRecorded = jobId === input.jobId && message.includes("moved into the queue") && objectRemoved;
    }
  });

  if (result.ok || result.code !== "CODEBASE_QUEUE_ACTIVATION_FAILED") throw new Error("Activation failure was not reported.");
  if (!removed || !failureRecorded) throw new Error("Activation failure did not clean storage and mark the queue.");
});
