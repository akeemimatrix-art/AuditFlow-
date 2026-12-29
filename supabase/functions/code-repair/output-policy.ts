export type RepairOutputAction =
  | "resume_or_sign"
  | "expired_charged"
  | "expired_unpaid";

export function classifyRepairOutputAction(
  expiresAt: string,
  hasCharge: boolean,
  now = Date.now()
): RepairOutputAction {
  const expiration = Date.parse(expiresAt);
  if (!Number.isFinite(expiration)) return hasCharge ? "expired_charged" : "expired_unpaid";
  if (expiration <= now) return hasCharge ? "expired_charged" : "expired_unpaid";
  return "resume_or_sign";
}
