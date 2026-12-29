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


export async function loadRepairPlanUsage(db: any, userId: string): Promise<RepairPlanUsage> {
  const { data, error } = await db.rpc("get_repair_plan_usage", { p_user: userId });
  if (error || !data || typeof data !== "object") {
    throw new Error("Repair plan usage could not be verified.");
  }
  return {
    plan: String(data.plan ?? "free"),
    active: data.active === true,
    quota: Math.max(0, Number(data.quota ?? 0)),
    used: Math.max(0, Number(data.used ?? 0)),
    remaining: Math.max(0, Number(data.remaining ?? 0)),
    period_start: typeof data.period_start === "string" ? data.period_start : null
  };
}

export async function settleRepairBuildForUser(
  db: any,
  userId: string,
  reference: string
): Promise<SettlementResult> {
  return await settleRepairBuild({
    reservePlan: () => db.rpc("reserve_repair_plan_allowance", {
      p_user: userId,
      p_ref: reference
    }),
    chargeCredit: () => db.rpc("charge_repair", {
      p_user: userId,
      p_ref: reference
    }),
    hasPlanReservation: async () => {
      const { data, error } = await db.from("repair_plan_usage")
        .select("request_ref")
        .eq("user_id", userId)
        .eq("request_ref", reference)
        .is("refunded_at", null)
        .maybeSingle();
      if (error) throw error;
      return Boolean(data);
    },
    hasCreditReservation: async () => {
      const { data, error } = await db.from("credit_ledger")
        .select("id")
        .eq("user_id", userId)
        .eq("payment_ref", reference)
        .eq("reason", "reserve")
        .maybeSingle();
      if (error) throw error;
      return Boolean(data);
    }
  });
}


export type ActivePaidPlan = "plus" | "pro" | "free";

export function getActivePaidPlan(
  planValue: unknown,
  planUntil: unknown,
  now = Date.now()
): ActivePaidPlan {
  const plan = String(planValue ?? "").toLowerCase();
  if (plan !== "plus" && plan !== "pro") return "free";
  if (typeof planUntil !== "string" || !planUntil.trim()) return "free";
  const expiry = Date.parse(planUntil);
  if (!Number.isFinite(expiry) || expiry <= now) return "free";
  return plan;
}
