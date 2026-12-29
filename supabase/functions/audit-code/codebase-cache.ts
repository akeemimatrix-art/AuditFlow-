export const CODEBASE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export function buildCodebaseCacheKey(isZip: boolean, safeName: string, sha256: string): string {
  const hash = String(sha256 || "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error("A complete SHA-256 hash is required.");
  const name = String(safeName || "").replace(/[\u0000-\u001f]/g, "").slice(0, 180);
  if (!name) throw new Error("A safe file name is required.");
  return (isZip ? "zip:" : "file:") + name + " (" + hash + ")";
}

export function isCodebaseCacheFresh(
  createdAt: string,
  now = Date.now(),
  ttlMs = CODEBASE_CACHE_TTL_MS
): boolean {
  const created = Date.parse(createdAt);
  return Number.isFinite(created) && created <= now && now - created < ttlMs;
}

export function shouldReuseCodebaseJob(
  status: string,
  unlocked: boolean,
  createdAt: string,
  now = Date.now()
): boolean {
  return (status === "preview_ready" || (status === "complete" && unlocked === true)) &&
    isCodebaseCacheFresh(createdAt, now);
}


export type CodebaseClaimState =
  | { action: "started"; jobId: string }
  | { action: "in_progress"; jobId: string }
  | { action: "reuse_preview"; jobId: string; unlocked: boolean; preview: unknown };

export function interpretCodebaseClaim(value: unknown): CodebaseClaimState | null {
  if (!value || typeof value !== "object") return null;
  const claim = value as Record<string, unknown>;
  const jobId = typeof claim.job_id === "string" ? claim.job_id : "";
  if (!jobId) return null;

  const cached = claim.cached === true;
  const status = String(claim.status ?? "");
  if (!cached) return status === "running" ? { action: "started", jobId } : null;
  if (status === "running") return { action: "in_progress", jobId };
  if (status === "preview_ready" || status === "complete") {
    return {
      action: "reuse_preview",
      jobId,
      unlocked: claim.unlocked === true,
      preview: claim.preview ?? null
    };
  }
  return null;
}
