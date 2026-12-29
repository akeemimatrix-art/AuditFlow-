export type PaymentOrderForVerification = {
  reference: string;
  amount: number | string;
  currency: string;
};

export type ProviderVerificationResult = {
  paid: boolean;
  failed: boolean;
  status: string;
  matches: boolean;
  reason: "verified" | "provider_rejected" | "provider_unavailable" | "invalid_response" | "reference_mismatch" | "amount_mismatch" | "currency_mismatch" | "unrecognised_status";
};

const FAILED_STATUSES = new Set(["failed", "failure", "cancelled", "canceled", "expired", "rejected"]);

export function verifyProviderTransaction(
  order: PaymentOrderForVerification,
  payload: unknown
): ProviderVerificationResult {
  const root = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  const transactionValue = root.data && typeof root.data === "object"
    ? root.data as Record<string, unknown>
    : root;
  const status = String(transactionValue.status ?? "").toLowerCase();

  if (root.success === false) {
    return { paid: false, failed: false, status, matches: false, reason: "provider_rejected" };
  }
  if (transactionValue.reference !== order.reference) {
    return { paid: false, failed: false, status, matches: false, reason: "reference_mismatch" };
  }

  const expectedAmount = Number(order.amount);
  const actualAmount = Number(transactionValue.amount);
  if (!Number.isFinite(expectedAmount) || !Number.isFinite(actualAmount) || actualAmount !== expectedAmount) {
    return { paid: false, failed: false, status, matches: false, reason: "amount_mismatch" };
  }
  if (typeof transactionValue.currency !== "string" || transactionValue.currency !== order.currency) {
    return { paid: false, failed: false, status, matches: false, reason: "currency_mismatch" };
  }

  if (status === "success") {
    return { paid: true, failed: false, status, matches: true, reason: "verified" };
  }
  if (FAILED_STATUSES.has(status)) {
    return { paid: false, failed: true, status, matches: true, reason: "verified" };
  }
  return { paid: false, failed: false, status, matches: true, reason: "unrecognised_status" };
}
