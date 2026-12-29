import { parse } from "npm:@babel/parser@7.26.2";

export type ExactPatch = { original: string; replacement: string };
export type PatchResult =
  | { ok: true; source: string }
  | { ok: false; reason: "empty_patch" | "too_large" | "missing_original" | "ambiguous_original" | "unchanged" };

export type SyntaxValidation =
  | { ok: true; file: string; parser: "babel"; diagnostics: [] }
  | { ok: false; file: string; parser: "typescript"; diagnostics: string[] }
  | { ok: false; file: string; parser: "typescript"; diagnostics: string[] };

const MAX_PATCH_CHARS = 12000;
const SUPPORTED = /\.(?:js|jsx|ts|tsx)$/i;

export function applyExactPatch(source: string, patch: ExactPatch): PatchResult {
  if (!patch || typeof patch.original !== "string" || typeof patch.replacement !== "string" ||
      !patch.original.trim() || !patch.replacement.trim()) {
    return { ok: false, reason: "empty_patch" };
  }
  if (patch.original.length > MAX_PATCH_CHARS || patch.replacement.length > MAX_PATCH_CHARS) {
    return { ok: false, reason: "too_large" };
  }
  if (patch.original === patch.replacement) return { ok: false, reason: "unchanged" };

  const first = source.indexOf(patch.original);
  if (first < 0) return { ok: false, reason: "missing_original" };
  if (source.indexOf(patch.original, first + patch.original.length) >= 0) {
    return { ok: false, reason: "ambiguous_original" };
  }
  return { ok: true, source: source.slice(0, first) + patch.replacement + source.slice(first + patch.original.length) };
}

// Parse/transpile only. This never executes user code, imports or package scripts,
// and it is not a type-check or a test of runtime behaviour.
export function validateSourceSyntax(file: string, source: string): SyntaxValidation {
  if (!SUPPORTED.test(file)) return { ok: false, file, parser: "typescript", diagnostics: ["unsupported_file_type"] };

  const extension = file.toLowerCase().split(".").pop();
  const isTs = extension === "ts" || extension === "tsx";
  const isTsx = extension === "tsx";
  try {
    parse(source, {
      sourceType: "unambiguous",
      allowAwaitOutsideFunction: true,
      plugins: [
        "jsx",
        ...(isTs ? [["typescript", { isTSX: isTsx, allExtensions: true }] as any] : [])
      ]
    });
    return { ok: true, file, parser: "babel", diagnostics: [] };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, file, parser: "babel", diagnostics: [message.slice(0, 240)] };
  }
}
