import { verifyProviderTransaction } from "./payment-verification.ts";

const order = { reference: "AF-ORDER-123", amount: 19000, currency: "UGX" };

Deno.test("a successful exact provider match is payable", () => {
  const result = verifyProviderTransaction(order, {
    success: true,
    data: { reference: order.reference, amount: "19000", currency: "UGX", status: "success" }
  });
  if (!result.paid || result.failed || !result.matches || result.reason !== "verified") {
    throw new Error("Exact successful payment was not accepted.");
  }
});

Deno.test("wrong reference, amount or currency can never be fulfilled", () => {
  const cases = [
    [{ reference: "OTHER-ORDER", amount: 19000, currency: "UGX", status: "success" }, "reference_mismatch"],
    [{ reference: order.reference, amount: 19001, currency: "UGX", status: "success" }, "amount_mismatch"],
    [{ reference: order.reference, amount: 19000, currency: "USD", status: "success" }, "currency_mismatch"]
  ] as const;
  for (const [transaction, reason] of cases) {
    const result = verifyProviderTransaction(order, { success: true, data: transaction });
    if (result.paid || result.failed || result.matches || result.reason !== reason) {
      throw new Error("Mismatched transaction was not rejected: " + reason);
    }
  }
});

Deno.test("a failed status is actionable only for an exact order match", () => {
  const exact = verifyProviderTransaction(order, {
    data: { reference: order.reference, amount: 19000, currency: "UGX", status: "failed" }
  });
  if (exact.paid || !exact.failed || !exact.matches) throw new Error("Exact failed transaction not classified.");

  const wrongOrder = verifyProviderTransaction(order, {
    data: { reference: "OTHER", amount: 19000, currency: "UGX", status: "failed" }
  });
  if (wrongOrder.failed) throw new Error("Unrelated failed transaction could mark this order failed.");
});

Deno.test("provider-level rejection and unrecognised status do not grant access", () => {
  const rejected = verifyProviderTransaction(order, {
    success: false,
    data: { reference: order.reference, amount: 19000, currency: "UGX", status: "success" }
  });
  if (rejected.paid || rejected.failed || rejected.reason !== "provider_rejected") {
    throw new Error("Provider-level rejection was not honoured.");
  }

  const pending = verifyProviderTransaction(order, {
    data: { reference: order.reference, amount: 19000, currency: "UGX", status: "processing" }
  });
  if (pending.paid || pending.failed || pending.reason !== "unrecognised_status") {
    throw new Error("Non-final provider status was not left pending.");
  }
});

Deno.test("missing and malformed amounts fail closed", () => {
  for (const amount of [undefined, null, "", "not-a-number", Infinity, -Infinity]) {
    const result = verifyProviderTransaction(order, {
      data: { reference: order.reference, amount, currency: "UGX", status: "success" }
    });
    if (result.paid || result.matches || result.reason !== "amount_mismatch") {
      throw new Error("Malformed amount was accepted.");
    }
  }
});
