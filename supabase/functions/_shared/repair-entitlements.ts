export type RepairPlanUsage = {
  plan: string;
  active: boolean;
  quota: number;
  used: number;
  remaining: number;
  period_start: string | null;
};

export type RepairStartDecision =
  | { allowed: true; source: "plan" | "credit" | "existing" }
  | { allowed: false; reason: "no_allowance_or_credits" };

export function canStartRepairBuild(
  usage: Partial<RepairPlanUsage> | null | undefined,
  credits: number,
  existingReservation = false
): RepairStartDecision {
  if (existingReservation) return { allowed: true, source: "existing" };
  if (Number(usage?.remaining ?? 0) > 0) return { allowed: true, source: "plan" };
  if (Number(credits) > 0) return { allowed: true, source: "credit" };
  return { allowed: false, reason: "no_allowance_or_credits" };
}

export type SettlementResult =
  | { ok: true; source: "plan" | "credit"; reused: boolean }
  | { ok: false; reason: "plan_usage_unavailable" | "credit_settlement_unknown" | "no_credits" };

export type RepairSettlementDependencies = {
  reservePlan: () => Promise<{ data: boolean | null; error?: unknown }>;
  chargeCredit: () => Promise<{ data: boolean | null; error?: unknown }>;
  hasPlanReservation: () => Promise<boolean>;
  hasCreditReservation: () => Promise<boolean>;
};

export async function settleRepairBuild(
  dependencies: RepairSettlementDependencies
): Promise<SettlementResult> {
  const plan = await dependencies.reservePlan().catch(() => ({ data: null, error: true }));
  if (plan.error) {
    try {
      if (await dependencies.hasPlanReservation()) return { ok: true, source: "plan", reused: true };
      if (await dependencies.hasCreditReservation()) return { ok: true, source: "credit", reused: true };
    } catch {
      // The caller must retry with the same idempotency reference.
    }
    return { ok: false, reason: "plan_usage_unavailable" };
  }
  if (plan.data === true) return { ok: true, source: "plan", reused: false };

  const credit = await dependencies.chargeCredit().catch(() => ({ data: null, error: true }));
  if (!credit.error && credit.data === true) return { ok: true, source: "credit", reused: false };
  if (credit.error) {
    try {
      if (await dependencies.hasCreditReservation()) return { ok: true, source: "credit", reused: true };
      if (await dependencies.hasPlanReservation()) return { ok: true, source: "plan", reused: true };
    } catch {
      // Keep the request open for an idempotent retry instead of guessing.
    }
    return { ok: false, reason: "credit_settlement_unknown" };
  }
  return { ok: false, reason: "no_credits" };
}
