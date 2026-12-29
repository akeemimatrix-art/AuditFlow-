import {
  classifySensitiveZipPath,isIgnoredZipPath,isSafeZipEntryAttributes,normalizeZipEntryPath,isSupportedScriptPath
} from "./zip-safety.ts";

Deno.test("shared ZIP path guard blocks traversal and non-portable paths",()=>{
  for(const path of ["../secret.js","src/../../secret.js","/etc/passwd","C:/temp/file.js","..\\secret.js","src\\index.ts","safe/\u0000bad.js"])
    if(normalizeZipEntryPath(path).ok)throw new Error("Unsafe path accepted: "+JSON.stringify(path));
});
Deno.test("shared ZIP path guard accepts relative POSIX paths and limits nesting",()=>{
  const safe=normalizeZipEntryPath("src/components/Button.tsx");
  if(!safe.ok||safe.path!=="src/components/Button.tsx")throw new Error("Valid relative path rejected.");
  if(normalizeZipEntryPath(Array(22).fill("dir").join("/")+"/file.js").ok)throw new Error("Deep path accepted.");
});
Deno.test("ZIP metadata guard rejects symbolic links and special entries",()=>{
  if(isSafeZipEntryAttributes(0o120777<<16))throw new Error("Symlink accepted.");
  if(isSafeZipEntryAttributes(0o010644<<16))throw new Error("Special file accepted.");
  if(!isSafeZipEntryAttributes(0o100644<<16))throw new Error("Regular file rejected.");
  if(!isSafeZipEntryAttributes(0o040755<<16))throw new Error("Directory rejected.");
});
Deno.test("sensitive path classifier identifies environment, credential and private key files",()=>{
  const blocked=[".env",".env.production.local","settings/.env.development",".aws/credentials",".npmrc","service-account.json","id_ed25519","tls/private.pem"];
  if(blocked.some(path=>!classifySensitiveZipPath(path)))throw new Error("A sensitive path was not detected.");
  const safe=[".env.example",".env.sample","src/index.ts"];
  if(safe.some(path=>classifySensitiveZipPath(path)))throw new Error("A safe template/source path was flagged.");
});
Deno.test("build artefacts and non-script files are recognised",()=>{
  if(!isIgnoredZipPath("project/node_modules/pkg/index.js")||!isIgnoredZipPath("__MACOSX/file.js"))throw new Error("Excluded directory not recognised.");
  if(!isSupportedScriptPath("src/index.ts")||isSupportedScriptPath("dist/app.min.js"))throw new Error("Script path classifier failed.");
});


import { uniqueArchivePath } from "./zip-safety.ts";

Deno.test("generated changelog names never overwrite customer files",()=>{
  const existing=["AUDIT_CHANGELOG.md","AUDIT_CHANGELOG_2.md","src/AUDIT_CHANGELOG.md"];
  if(uniqueArchivePath(existing,"AUDIT_CHANGELOG.md")!=="AUDIT_CHANGELOG_3.md")throw new Error("Existing root changelogs were not preserved.");
  if(uniqueArchivePath(existing,"src/AUDIT_CHANGELOG.md")!=="src/AUDIT_CHANGELOG_2.md")throw new Error("Nested changelog collision was not handled.");
  if(uniqueArchivePath(existing,"docs/CHANGELOG.md")!=="docs/CHANGELOG.md")throw new Error("Unused changelog path should be retained.");
});
