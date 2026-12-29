import { hasExplicitAccountDeletionConfirmation } from "./guard.ts";

Deno.test("account deletion requires the exact confirmation phrase", () => {
  if (!hasExplicitAccountDeletionConfirmation({ confirmation: "DELETE MY ACCOUNT" })) {
    throw new Error("Exact account deletion confirmation was rejected.");
  }
});
Deno.test("account deletion rejects missing, partial and wrong confirmation", () => {
  for (const value of [null, {}, { confirmation: "" }, { confirmation: "delete my account" }, { confirmation: "DELETE ACCOUNT" }]) {
    if (hasExplicitAccountDeletionConfirmation(value)) throw new Error("Invalid deletion confirmation was accepted.");
  }
});
