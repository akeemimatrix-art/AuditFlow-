export const REQUIRED_ACCOUNT_DELETION_CONFIRMATION = "DELETE MY ACCOUNT";

export function hasExplicitAccountDeletionConfirmation(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  return (value as Record<string, unknown>).confirmation === REQUIRED_ACCOUNT_DELETION_CONFIRMATION;
}
