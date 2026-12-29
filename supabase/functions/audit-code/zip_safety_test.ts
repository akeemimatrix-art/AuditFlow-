import {
  classifySensitiveZipPath,isIgnoredZipPath,isSafeZipEntryAttributes,isSupportedAuditPath,
  normalizeZipEntryPath,MAX_ARCHIVE_ENTRIES,MAX_ANALYSED_FILES,MAX_EXPANDED_BYTES
} from "./zip-safety.ts";

Deno.test("ZIP paths reject traversal, absolute paths and Windows escapes",()=>{
  for(const path of ["../secrets.js","..\\secrets.js","src\\components\\Button.tsx","/etc/passwd","C:\\temp\\a.js","\\\\server\\share\\x.js","safe/../../x.js","safe/\u0000bad.js"])
    if(normalizeZipEntryPath(path).ok)throw new Error("Unsafe ZIP path accepted: "+JSON.stringify(path));
});
Deno.test("ZIP paths allow safe nested project paths and normalize separators",()=>{
  const r=normalizeZipEntryPath("src/components/Button.tsx");
  if(!r.ok||r.path!=="src/components/Button.tsx")throw new Error("Safe POSIX path was rejected.");
});
Deno.test("ZIP path length and depth are bounded",()=>{
  if(normalizeZipEntryPath(Array(22).fill("folder").join("/")+"/file.js").ok)throw new Error("Overly deep path accepted.");
  if(normalizeZipEntryPath("a".repeat(401)+".js").ok)throw new Error("Overly long path accepted.");
  if(MAX_ARCHIVE_ENTRIES!==1000||MAX_ANALYSED_FILES!==500||MAX_EXPANDED_BYTES!==8_000_000)throw new Error("Archive limits changed unexpectedly.");
});
Deno.test("ZIP symlinks and special Unix files are rejected",()=>{
  if(isSafeZipEntryAttributes(0o120777<<16))throw new Error("Symlink accepted.");
  if(!isSafeZipEntryAttributes(0o100644<<16))throw new Error("Regular file incorrectly rejected.");
  if(!isSafeZipEntryAttributes(0o040755<<16))throw new Error("Directory incorrectly rejected.");
  if(isSafeZipEntryAttributes(0o010644<<16))throw new Error("FIFO/special file accepted.");
});
Deno.test("environment files, credentials and private keys are classified",()=>{
  const blocked=[[".env","environment file"],[".env.production.local","environment file"],["config/.env.development","environment file"],[".aws/credentials","credential file"],[".npmrc","credential file"],["service-account.json","credential file"],["id_ed25519","private key"],["certs/server.pem","private key"]] as const;
  for(const [path,expected] of blocked)if(classifySensitiveZipPath(path)!==expected)throw new Error("Did not classify "+path);
  for(const safe of [".env.example",".env.sample","src/index.ts"])if(classifySensitiveZipPath(safe))throw new Error("Safe path classified as secret: "+safe);
});
Deno.test("build output and non-source assets are excluded from code scanning",()=>{
  if(!isIgnoredZipPath("project/node_modules/pkg/index.js"))throw new Error("node_modules was not excluded.");
  if(!isIgnoredZipPath(".git/config"))throw new Error(".git was not excluded.");
  if(!isSupportedAuditPath("src/main.ts"))throw new Error("Supported TypeScript file rejected.");
  if(!isSupportedAuditPath("package-lock.json"))throw new Error("package-lock.json should remain supported for dependency analysis.");
  if(isSupportedAuditPath("image.png"))throw new Error("Binary image accepted as source.");
});
