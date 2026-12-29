import type { RuleMetadata } from "./rules.ts";

export type RuleFindingAdder = (
  category: string,
  penalty: number,
  title: string,
  path: string,
  line: number,
  snippet: string,
  metadata?: RuleMetadata
) => void;

export function createRuleFindingBridge(
  add: RuleFindingAdder,
  isSensitive: (snippet: string) => boolean
) {
  return (
    category: string,
    penalty: number,
    title: string,
    path: string,
    line: number,
    snippet: string,
    metadata?: RuleMetadata
  ) => {
    add(
      category,
      penalty,
      title,
      path,
      line,
      isSensitive(snippet) ? "[redacted]" : snippet,
      metadata
    );
  };
}
