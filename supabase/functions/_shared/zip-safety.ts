// Shared archive safety utilities for every ZIP-processing Edge Function.
export const MAX_ARCHIVE_ENTRIES = 1500;
export const MAX_ARCHIVE_FILES = 1500;
export const MAX_ARCHIVE_EXPANDED_BYTES = 80_000_000;
export const MAX_ARCHIVE_ENTRY_BYTES = 30_000_000;

export type SafeZipPath = { ok:true; path:string } | { ok:false; reason:string };

export function normalizeZipEntryPath(input:string):SafeZipPath {
  if(typeof input!=="string"||!input.length)return {ok:false,reason:"empty path"};
  if(input.length>400)return {ok:false,reason:"path too long"};
  if(/[\u0000-\u001f\u007f]/.test(input))return {ok:false,reason:"control character in path"};
  if(input.includes("\\"))return {ok:false,reason:"non-portable backslash separator"};
  if(input.startsWith("/")||/^[a-z]:/i.test(input)||input.startsWith("//"))return {ok:false,reason:"absolute path"};
  const core=input.replace(/\/+$/,"");
  if(!core)return {ok:false,reason:"empty path"};
  const parts=core.split("/");
  if(parts.length>20)return {ok:false,reason:"path too deeply nested"};
  if(parts.some(p=>!p||p==="."||p===".."))return {ok:false,reason:"unsafe path segment"};
  if(parts.some(p=>p.length>150||p.includes(":")))return {ok:false,reason:"unsafe path component"};
  if(parts.some(p=>/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i.test(p)))return {ok:false,reason:"reserved device filename"};
  return {ok:true,path:parts.join("/")};
}

export function isSafeZipEntryAttributes(attrs:number|undefined):boolean {
  if(!Number.isFinite(attrs))return true;
  const type=(Number(attrs)>>>16)&0xF000;
  return type===0||type===0x8000||type===0x4000;
}

export type SensitiveZipKind="environment file"|"credential file"|"private key";
export function classifySensitiveZipPath(path:string):SensitiveZipKind|null {
  const name=path.toLowerCase(),base=name.split("/").pop()||"";
  if(/^\.env(?:\.(?!example$|sample$|template$|dist$)[a-z0-9._-]+)?$/i.test(base))return "environment file";
  if(/(?:^|\/)\.aws\/credentials$/i.test(name)||
     /(?:^|\/)\.npmrc$/i.test(name)||
     /(?:^|\/)\.pypirc$/i.test(name)||
     /(?:^|\/)application_default_credentials\.json$/i.test(name)||
     /(?:^|\/)(?:credentials|service[-_.]?account|firebase-adminsdk[^/]*)\.json$/i.test(name))return "credential file";
  if(/^(?:id_rsa|id_ed25519|id_ecdsa|id_dsa)$/i.test(base)||/\.(?:pem|key|p12|pfx|keystore)$/i.test(base))return "private key";
  return null;
}

export function isIgnoredZipPath(path:string):boolean {
  return path.split("/").some(p=>/^(?:node_modules|\.git|dist|build|vendor|venv|__pycache__|\.next|__MACOSX|coverage|\.turbo|\.DS_Store|Thumbs\.db)$/i.test(p));
}

export function isSupportedScriptPath(path:string):boolean {
  return /\.(?:js|jsx|ts|tsx|mjs|cjs)$/i.test(path)&&!(/\.min\.js$/i.test(path));
}


export function uniqueArchivePath(existingPaths: Iterable<string>, preferred: string): string {
  const existing = new Set(existingPaths);
  if (!existing.has(preferred)) return preferred;
  const slash = preferred.lastIndexOf("/");
  const folder = preferred.slice(0, slash + 1);
  const name = preferred.slice(slash + 1);
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : "";
  let index = 2;
  let candidate = "";
  do {
    candidate = folder + stem + "_" + index++ + extension;
  } while (existing.has(candidate));
  return candidate;
}
