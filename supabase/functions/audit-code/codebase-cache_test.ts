import {
  buildCodebaseCacheKey,
  isCodebaseCacheFresh,
  shouldReuseCodebaseJob
} from "./codebase-cache.ts";

const hashA="0123456789abcdef".repeat(4);
const hashB="0123456789abcdee".repeat(4);

Deno.test("codebase cache key uses the full SHA-256 hash",()=>{
  const first=buildCodebaseCacheKey(true,"project.zip",hashA);
  const second=buildCodebaseCacheKey(true,"project.zip",hashB);
  if(first===second)throw new Error("Different SHA-256 hashes collided.");
  if(!first.endsWith(hashA+")"))throw new Error("Cache key did not retain the full digest.");
  if(buildCodebaseCacheKey(false,"index.ts",hashA)===first)throw new Error("A source file and ZIP shared a cache key.");
});

Deno.test("cache keys reject incomplete or malformed hashes",()=>{
  for(const hash of ["","abc","g".repeat(64),"0".repeat(63)]){
    let threw=false;
    try{buildCodebaseCacheKey(true,"project.zip",hash);}catch{threw=true;}
    if(!threw)throw new Error("Malformed hash was accepted.");
  }
});

Deno.test("cache freshness is bounded to the 24-hour window",()=>{
  const now=Date.parse("2026-12-29T20:00:00Z");
  if(!isCodebaseCacheFresh("2026-12-29T19:00:00Z",now))throw new Error("Fresh scan was not reusable.");
  if(isCodebaseCacheFresh("2026-12-28T19:59:59Z",now))throw new Error("Expired scan was reused.");
  if(isCodebaseCacheFresh("invalid",now))throw new Error("Invalid cache timestamp was accepted.");
  if(isCodebaseCacheFresh("2026-12-29T21:00:00Z",now))throw new Error("Future cache timestamp was accepted.");
});

Deno.test("preview-ready and already-unlocked completed jobs are reusable",()=>{
  const recent="2026-12-29T19:00:00Z";
  const now=Date.parse("2026-12-29T20:00:00Z");
  if(!shouldReuseCodebaseJob("preview_ready",false,recent,now))throw new Error("Saved preview was not reusable.");
  if(!shouldReuseCodebaseJob("complete",true,recent,now))throw new Error("Unlocked report was not reusable.");
  if(shouldReuseCodebaseJob("complete",false,recent,now))throw new Error("Unconfirmed completed job was reused.");
  if(shouldReuseCodebaseJob("failed",false,recent,now))throw new Error("Failed scan was reused.");
});
