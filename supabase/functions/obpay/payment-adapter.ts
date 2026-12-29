import {
  verifyProviderTransaction,
  type PaymentOrderForVerification,
  type ProviderVerificationResult
} from "./payment-verification.ts";

export type ProviderFetch = (input: string | URL, init?: RequestInit) => Promise<Response>;

export async function lookupObPayTransaction(
  order: PaymentOrderForVerification,
  apiKey: string,
  apiBase: string,
  fetcher: ProviderFetch = fetch
): Promise<ProviderVerificationResult> {
  if (!apiKey || !apiBase) {
    return {
      paid: false, failed: false, status: "not_configured",
      matches: false, reason: "provider_unavailable"
    };
  }

  const url = apiBase.replace(/\/+$/, "") +
    "/transactions/" + encodeURIComponent(order.reference);

  let response: Response;
  try {
    response = await fetcher(url, {
      method: "GET",
      headers: {
        Authorization: "Bearer " + apiKey,
        Accept: "application/json"
      },
      signal: AbortSignal.timeout(20_000)
    });
  } catch {
    return {
      paid: false, failed: false, status: "unavailable",
      matches: false, reason: "provider_unavailable"
    };
  }

  if (!response.ok) {
    return {
      paid: false, failed: false, status: "http_" + response.status,
      matches: false, reason: "provider_unavailable"
    };
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return {
      paid: false, failed: false, status: "invalid_json",
      matches: false, reason: "invalid_response"
    };
  }

  return verifyProviderTransaction(order, payload);
}
