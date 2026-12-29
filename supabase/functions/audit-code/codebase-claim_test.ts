import {
  interpretCodebaseClaim
} from "./codebase-cache.ts";

Deno.test("a new atomic claim starts exactly one new scan",()=>{
  const result=interpretCodebaseClaim({
    job_id:"new-job",cached:false,status:"running",unlocked:false
  });
  if(result?.action!=="started"||result.jobId!=="new-job")throw new Error("New scan claim was not interpreted.");
});

Deno.test("concurrent duplicate submission reuses the active scan instead of starting another",()=>{
  const result=interpretCodebaseClaim({
    job_id:"existing-job",cached:true,status:"running",unlocked:false
  });
  if(result?.action!=="in_progress"||result.jobId!=="existing-job")throw new Error("Concurrent scan was not recognized.");
});

Deno.test("preview-ready and completed jobs are reused with their unlock state",()=>{
  const preview=interpretCodebaseClaim({job_id:"preview",cached:true,status:"preview_ready",preview:{overall:80}});
  const completed=interpretCodebaseClaim({job_id:"complete",cached:true,status:"complete",unlocked:true,preview:{overall:90}});
  if(preview?.action!=="reuse_preview"||preview.unlocked)throw new Error("Saved preview was not reused correctly.");
  if(completed?.action!=="reuse_preview"||!completed.unlocked)throw new Error("Unlocked report was not marked as reusable.");
});

Deno.test("malformed and failed codebase claims fail closed",()=>{
  for(const value of [null,{}, {job_id:"id",cached:true,status:"failed"},{job_id:"",cached:false,status:"running"}]){
    if(interpretCodebaseClaim(value))throw new Error("Invalid codebase claim was accepted.");
  }
});
