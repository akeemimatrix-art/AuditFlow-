export function getUtcWeekStart(date = new Date()): string {
  const day = date.getUTCDay();
  const offsetFromMonday = (day + 6) % 7;
  const monday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - offsetFromMonday));
  return monday.toISOString().slice(0, 10);
}

export function shouldReceiveWeeklySummary(metadata: Record<string, unknown> | null | undefined): boolean {
  return metadata?.weekly_reports === true;
}

export function isValidWeeklySummaryCronRequest(expected: string, provided: string): boolean {
  if (!expected || !provided || expected.length !== provided.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) {
    difference |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  }
  return difference === 0;
}

export function summarizeWeeklyAuditActivity(rows: Array<{ status?: string | null }>) {
  return {
    total: rows.length,
    completed: rows.filter(row => row.status === "complete").length,
    failed: rows.filter(row => row.status === "failed").length,
    previewsReady: rows.filter(row => row.status === "preview_ready").length,
    inProgress: rows.filter(row => ["queued", "running", "unlocking"].includes(String(row.status))).length
  };
}
