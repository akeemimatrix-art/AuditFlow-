// Defensive ZIP path and entry checks shared by the audit ingestion pipeline.
export const MAX_ARCHIVE_ENTRIES = 1000;
export const MAX_ANALYSED_FILES = 500;
export const MAX_EXPANDED_BYTES = 8_000_000;
export const MAX_SOURCE_FILE_BYTES = 200_000;
export const MAX_PACKAGE_LOCK_BYTES = 2_000_000;
export const MAX_PATH_LENGTH = 400;
export const MAX_PATH_DEPTH = 20;

export type SafePathResult = { ok:true; path:string } | { ok:false; reason:string };

export function normalizeZipEntryPath(input:string):SafePathResult {
  if (typeof input !== "string" || input.length === 0) return {ok:false,reason:"empty path"};
  if (input.length > MAX_PATH_LENGTH) return {ok:false,reason:"path too long"};
  if (/[\u0000-\u001f\u007f]/.test(input)) return {ok:false,reason:"control character in path"};
  if (input.includes("\\")) return {ok:false,reason:"non-portable backslash separator"};
  const slash = input;
  if (slash.startsWith("/") || /^[a-z]:/i.test(slash) || slash.startsWith("//")) return {ok:false,reason:"absolute path"};
  const core = slash.replace(/\/+$/,"");
  if (!core) return {ok:false,reason:"empty path"};
  const segments = core.split("/");
  if (segments.length > MAX_PATH_DEPTH) return {ok:false,reason:"path too deeply nested"};
  if (segments.some(part => !part || part === "." || part === "..")) return {ok:false,reason:"unsafe path segment"};
  if (segments.some(part => part.length > 150 || part.includes(":"))) return {ok:false,reason:"unsafe path component"};
  if (segments.some(part => /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i.test(part))) return {ok:false,reason:"reserved device filename"};
  return {ok:true,path:segments.join("/")};
}

export function isSafeZipEntryAttributes(attrs:number|undefined):boolean {
  if (!Number.isFinite(attrs)) return true;
  const fileType = ((Number(attrs) >>> 16) & 0xF000);
  return fileType === 0 || fileType === 0x8000 || fileType === 0x4000;
}

export type SensitivePathKind = "environment file" | "credential file" | "private key";
export function classifySensitiveZipPath(path:string):SensitivePathKind|null {
  const normalized=path.toLowerCase(), base=normalized.split("/").pop()||"";
  if (/^\.env(?:\.(?!example$|sample$|template$|dist$)[a-z0-9._-]+)?$/i.test(base)) return "environment file";
  if (/(?:^|\/)\.aws\/credentials$/i.test(normalized) ||
      /(?:^|\/)\.npmrc$/i.test(normalized) ||
      /(?:^|\/)\.pypirc$/i.test(normalized) ||
      /(?:^|\/)application_default_credentials\.json$/i.test(normalized) ||
      /(?:^|\/)(?:credentials|service[-_.]?account|firebase-adminsdk[^/]*)\.json$/i.test(normalized)) return "credential file";
  if (/^(?:id_rsa|id_ed25519|id_ecdsa|id_dsa)$/i.test(base) || /\.(?:pem|key|p12|pfx|keystore)$/i.test(base)) return "private key";
  return null;
}

export function isIgnoredZipPath(path:string):boolean {
  return path.split("/").some(part=>/^(?:node_modules|\.git|dist|build|vendor|venv|__pycache__|\.next|__MACOSX|coverage|\.turbo)$/i.test(part));
}

export function isSupportedAuditPath(path:string):boolean {
  return /\.(?:js|jsx|ts|tsx|mjs|cjs|py|php|rb|go|java|kt|swift|dart|cs|rs|sql|html|css|scss|vue|svelte|json|ya?ml|toml)$/i.test(path) ||
    /(^|\/)requirements\.txt$/i.test(path) || /(^|\/)package-lock\.json$/i.test(path);
}

export function maxBytesForAuditPath(path:string):number {
  return /(^|\/)package-lock\.json$/i.test(path)?MAX_PACKAGE_LOCK_BYTES:MAX_SOURCE_FILE_BYTES;
}
