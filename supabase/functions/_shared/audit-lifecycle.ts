export type PreviewFinding = { title: string; value?: string | number | null };
export type AuditPreview = {
  url: string;
  overall: number;
  scores: Record<string, number>;
  total: number;
  top: Array<{ title: string; value: string }>;
};

export function buildAuditPreview(
  url: string,
  scores: Record<string, number>,
  findings: PreviewFinding[]
): AuditPreview {
  const values = Object.values(scores).filter(value => Number.isFinite(value));
  const average = values.length
    ? Math.round(values.reduce((sum, score) => sum + score, 0) / values.length)
    : 0;

  return {
    url,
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
