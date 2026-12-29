import ts from "npm:typescript@5.7.3";

export type ExactPatch = { original: string; replacement: string };
export type PatchResult =
  | { ok: true; source: string }
  | { ok: false; reason: "empty_patch" | "too_large" | "missing_original" | "ambiguous_original" | "unchanged" };

export type SyntaxValidation =
  | { ok: true; file: string; parser: "typescript"; diagnostics: [] }
  | { ok: false; file: string; parser: "typescript"; diagnostics: string[] }
  | { ok: false; file: string; parser: "typescript"; diagnostics: ["unsupported_file_type"] };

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
  const jsx = extension === "jsx" || extension === "tsx";
  const result = ts.transpileModule(source, {
    fileName: file,
    reportDiagnostics: true,
    compilerOptions: {
      allowJs: true,
      checkJs: false,
      jsx: jsx ? ts.JsxEmit.Preserve : ts.JsxEmit.None,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      isolatedModules: true,
      noEmit: false
    }
  });

  const diagnostics = (result.diagnostics || [])
    .filter(item => item.category === ts.DiagnosticCategory.Error)
    .slice(0, 20)
    .map(item => ts.flattenDiagnosticMessageText(item.messageText, " ").slice(0, 240));

  return diagnostics.length
    ? { ok: false, file, parser: "typescript", diagnostics }
    : { ok: true, file, parser: "typescript", diagnostics: [] };
}
