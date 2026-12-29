import { timingSafeEqual } from "./worker-policy.ts";

Deno.test("background worker accepts only its exact configured token",()=>{
  if(!timingSafeEqual("a".repeat(72),"a".repeat(72)))throw new Error("Matching worker token rejected.");
  if(timingSafeEqual("a".repeat(72),"b".repeat(72)))throw new Error("Wrong worker token accepted.");
  if(timingSafeEqual("",""))throw new Error("Empty worker token accepted.");
  if(timingSafeEqual("abc","abcd"))throw new Error("Different-length worker token accepted.");
});


import {
  CODEBASE_OBJECT_CLEANUP_MIN_AGE_MS,
  shouldCleanupCodebaseObject
} from "./worker-policy.ts";

Deno.test("completed and permanently failed codebase uploads become eligible for cleanup",()=>{
  const now=Date.parse("2026-12-30T12:00:00.000Z");
  const old=new Date(now-CODEBASE_OBJECT_CLEANUP_MIN_AGE_MS-1).toISOString();
  for(const status of ["complete","failed"]){
    if(!shouldCleanupCodebaseObject(status,"user/job/source.zip",old,now)) {
      throw new Error("Terminal upload was not eligible for cleanup: "+status);
    }
  }
});

Deno.test("queued, processing and uploading codebase files are retained",()=>{
  const now=Date.parse("2026-12-30T12:00:00.000Z");
  const old=new Date(now-CODEBASE_OBJECT_CLEANUP_MIN_AGE_MS*10).toISOString();
  for(const status of ["queued","processing","uploading","cancelled"]){
    if(shouldCleanupCodebaseObject(status,"user/job/source.zip",old,now)) {
      throw new Error("A retryable or unsupported upload was selected for cleanup: "+status);
    }
  }
});

Deno.test("cleanup requires a real path and an old valid processed timestamp",()=>{
  const now=Date.parse("2026-12-30T12:00:00.000Z");
  const old=new Date(now-CODEBASE_OBJECT_CLEANUP_MIN_AGE_MS*2).toISOString();
  const young=new Date(now-1000).toISOString();
  if(shouldCleanupCodebaseObject("failed",null,old,now))throw new Error("Missing path was eligible.");
  if(shouldCleanupCodebaseObject("failed","",old,now))throw new Error("Empty path was eligible.");
  if(shouldCleanupCodebaseObject("failed","user/job/source.zip",null,now))throw new Error("Missing timestamp was eligible.");
  if(shouldCleanupCodebaseObject("failed","user/job/source.zip","not-a-date",now))throw new Error("Invalid timestamp was eligible.");
  if(shouldCleanupCodebaseObject("failed","user/job/source.zip",young,now))throw new Error("A recently failed upload was deleted too soon.");
});
