export const DEVELOPER_API_DAILY_LIMIT = 120;

export type DeveloperApiUsageDecision = "allow" | "rate_limited" | "unavailable";

export function classifyDeveloperApiUsage(
  count: unknown,
  hasError: boolean
): DeveloperApiUsageDecision {
  if (hasError || typeof count !== "number" || !Number.isInteger(count) || count < 1) {
    return "unavailable";
  }
  return count > DEVELOPER_API_DAILY_LIMIT ? "rate_limited" : "allow";
}
