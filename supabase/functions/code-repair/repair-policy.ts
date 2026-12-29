export type SecurityIssue = {
  id: number;
  path: string;
  title: string;
  line: number;
  code?: string;
  secret?: boolean;
};

export type GeneratedCodePatch = {
  id: number;
  path: string;
  original: string;
  replacement: string;
  reason: string;
};

export type PatchValidation =
  | { ok: true; patch: GeneratedCodePatch }
  | { ok: false; reason: string };

const MAX_FRAGMENT_CHARS = 2000;
const MAX_REASON_CHARS = 240;

export function validateGeneratedCodePatch(
  value: unknown,
  issue: SecurityIssue
): PatchValidation {
  if (!value || typeof value !== "object") return { ok: false, reason: "not_an_object" };
  const patch = value as Record<string, unknown>;

  if (patch.id !== issue.id || patch.path !== issue.path || issue.secret === true) {
    return { ok: false, reason: "finding_mismatch" };
  }
  if (typeof patch.original !== "string" || typeof patch.replacement !== "string" ||
      typeof patch.reason !== "string") {
    return { ok: false, reason: "missing_patch_fields" };
  }
  if (!patch.original.trim() || !patch.replacement.trim() ||
      patch.original.length > MAX_FRAGMENT_CHARS ||
      patch.replacement.length > MAX_FRAGMENT_CHARS) {
    return { ok: false, reason: "invalid_patch_size" };
  }
  if (!issue.code || !issue.code.includes(patch.original)) {
    return { ok: false, reason: "patch_outside_finding_context" };
  }
  const reason = patch.reason.replace(/\s+/g, " ").trim().slice(0, MAX_REASON_CHARS);
  if (!reason) return { ok: false, reason: "missing_reason" };

  return {
    ok: true,
    patch: {
      id: issue.id,
      path: issue.path,
      original: patch.original,
      replacement: patch.replacement,
      reason
    }
  };
}

export function issueCounts(issues: SecurityIssue[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const issue of issues) {
    const key = issue.path + "\u0000" + issue.title;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

export function patchReducesTargetIssue(
  before: SecurityIssue[],
  after: SecurityIssue[],
  target: SecurityIssue
): boolean {
  const beforeCounts = issueCounts(before);
  const afterCounts = issueCounts(after);
  const targetKey = target.path + "\u0000" + target.title;

  if ((afterCounts.get(targetKey) ?? 0) >= (beforeCounts.get(targetKey) ?? 0)) return false;
  for (const [key, count] of afterCounts) {
    if (count > (beforeCounts.get(key) ?? 0)) return false;
  }
  return true;
}
