export type PreviewFinding = { title: string; value?: string | number | null };
export type AuditPreview = {
  /** URL submitted by the customer; retained for cache identity and history. */
  url: string;
  requested_url: string;
  /** URL Google PageSpeed reports that it actually audited after redirects. */
  audited_url: string;
  redirected: boolean;
  overall: number;
  scores: Record<string, number>;
  total: number;
  top: Array<{ title: string; value: string }>;
};

export function buildAuditPreview(
  url: string,
  scores: Record<string, number>,
  findings: PreviewFinding[],
  auditedUrl: string = url
): AuditPreview {
  const values = Object.values(scores).filter(value => Number.isFinite(value));
  const average = values.length
    ? Math.round(values.reduce((sum, score) => sum + score, 0) / values.length)
    : 0;

  return {
    url,
    requested_url: url,
    audited_url: auditedUrl,
    redirected: auditedUrl !== url,
    overall: average,
    scores: { ...scores },
    total: findings.length,
    top: findings.slice(0, 3).map(finding => ({
      title: String(finding.title ?? "").slice(0, 240),
      value: String(finding.value ?? "").slice(0, 180)
    }))
  };
}

export type UnlockJobState = {
  user_id: string;
  unlocked: boolean;
  status: string;
};

export type UnlockDecision = "not_found" | "reuse_saved_report" | "reserve_and_build" | "not_ready";

export function classifyUnlockJob(
  job: UnlockJobState | null | undefined,
  userId: string
): UnlockDecision {
  if (!job || !userId || job.user_id !== userId) return "not_found";
  if (job.unlocked) return "reuse_saved_report";
  if (job.status === "preview_ready") return "reserve_and_build";
  return "not_ready";
}


export type CachedAuditJob = {
  id: string;
  user_id: string;
  preview: unknown;
  status: string;
  unlocked: boolean;
};

export function reuseCachedAuditPreview(
  job: CachedAuditJob | null | undefined,
  userId: string
): Record<string, unknown> | null {
  if (!job || !userId || job.user_id !== userId || !job.id ||
      !job.preview || typeof job.preview !== "object" || Array.isArray(job.preview)) {
    return null;
  }

  const isSavedPreview = job.status === "preview_ready";
  const isUnlockedReport = job.status === "complete" && job.unlocked === true;
  if (!isSavedPreview && !isUnlockedReport) return null;

  return {
    ...(job.preview as Record<string, unknown>),
    job_id: job.id,
    unlocked: job.unlocked === true,
    cached: true
  };
}
