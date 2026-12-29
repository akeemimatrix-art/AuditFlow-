import {
  buildAuditPreview,
  classifyUnlockJob
} from "./audit-lifecycle.ts";

Deno.test("website preview exposes at most three finding teasers and retains the full count",()=>{
  const findings=Array.from({length:9},(_,index)=>({
    title:"Finding "+(index+1),
    value:"Evidence "+(index+1),
    description:"Private full detail "+(index+1)
  }));
  const preview=buildAuditPreview("https://example.com/",{
    Performance:80,SEO:90,Accessibility:70,"Best Practices":60
  },findings);
  if(preview.top.length!==3||preview.total!==9)throw new Error("Preview limits or total count are incorrect.");
  if(preview.top[0].title!=="Finding 1"||preview.top[2].title!=="Finding 3")throw new Error("Preview teasers are not the first three findings.");
  if(Object.keys(preview).includes("findings"))throw new Error("Full findings leaked into the preview payload.");
  if(JSON.stringify(preview).includes("Private full detail"))throw new Error("Private full finding details leaked into the preview.");
  if(preview.overall!==75)throw new Error("Overall preview score was calculated incorrectly.");
});

Deno.test("preview score handles empty and invalid score collections",()=>{
  const empty=buildAuditPreview("https://example.com/",{},[]);
  if(empty.overall!==0||empty.total!==0||empty.top.length!==0)throw new Error("Empty preview did not fail safely.");
  const valid=buildAuditPreview("https://example.com/",{A:100,B:Number.NaN},[]);
  if(valid.overall!==100)throw new Error("Non-finite score values affected the average.");
});

Deno.test("only the owner of an unlocked audit may reuse its saved report",()=>{
  const job={user_id:"owner-1",unlocked:true,status:"complete"};
  if(classifyUnlockJob(job,"owner-1")!=="reuse_saved_report")throw new Error("Owner could not reuse the saved report.");
  if(classifyUnlockJob(job,"other-user")!=="not_found")throw new Error("Another user could access the saved report.");
  if(classifyUnlockJob(null,"owner-1")!=="not_found")throw new Error("Missing audit was not rejected.");
});

Deno.test("only a ready and not-yet-unlocked audit can reserve an unlock",()=>{
  const ready={user_id:"owner-1",unlocked:false,status:"preview_ready"};
  if(classifyUnlockJob(ready,"owner-1")!=="reserve_and_build")throw new Error("Ready preview could not be unlocked.");
  for(const status of ["running","queued","failed","complete","unlocking"]){
    if(classifyUnlockJob({...ready,status},"owner-1")!=="not_ready")throw new Error("Non-ready audit was eligible: "+status);
  }
  if(classifyUnlockJob({...ready,user_id:"other-user"},"owner-1")!=="not_found")throw new Error("Foreign audit was eligible.");
});


import { reuseCachedAuditPreview } from "./audit-lifecycle.ts";

Deno.test("repeat website audits reuse the saved unlocked report without charging again",()=>{
  const reused=reuseCachedAuditPreview({
    id:"job-complete",user_id:"owner-1",status:"complete",unlocked:true,
    preview:{url:"https://example.com/",overall:88,scores:{Performance:88},total:2,top:[]}
  },"owner-1");
  if(!reused||reused.job_id!=="job-complete"||reused.unlocked!==true||reused.cached!==true) {
    throw new Error("An already-unlocked URL audit was not reused.");
  }
  if(reused.overall!==88)throw new Error("Saved preview data was not preserved.");
});

Deno.test("repeat website audits reuse saved previews that have not been unlocked",()=>{
  const reused=reuseCachedAuditPreview({
    id:"job-preview",user_id:"owner-1",status:"preview_ready",unlocked:false,
    preview:{url:"https://example.com/",overall:81,scores:{Performance:81},total:3,top:[]}
  },"owner-1");
  if(!reused||reused.unlocked!==false||reused.cached!==true) {
    throw new Error("A saved preview was not reused.");
  }
});

Deno.test("website audit cache does not reuse failed, active or foreign jobs",()=>{
  const base={id:"job",user_id:"owner-1",unlocked:false,preview:{overall:80}};
  for(const status of ["running","unlocking","failed","complete"]){
    if(reuseCachedAuditPreview({...base,status}, "owner-1")) {
      throw new Error("An ineligible status was reused: "+status);
    }
  }
  if(reuseCachedAuditPreview({...base,status:"complete",unlocked:true},"other-user")) {
    throw new Error("A foreign user's report was reused.");
  }
  if(reuseCachedAuditPreview({...base,status:"preview_ready",preview:null},"owner-1")) {
    throw new Error("A job without preview data was reused.");
  }
});


Deno.test("audit preview discloses the final URL when PageSpeed followed a redirect",()=>{
  const preview=buildAuditPreview(
    "http://example.com/",
    {Performance:90,SEO:95},
    [],
    "https://www.example.com/"
  );
  if(preview.url!=="http://example.com/"||preview.requested_url!=="http://example.com/") {
    throw new Error("The original submitted URL was not retained.");
  }
  if(preview.audited_url!=="https://www.example.com/"||preview.redirected!==true) {
    throw new Error("The final audited URL was not disclosed.");
  }
});

Deno.test("audit preview does not claim a redirect when the final URL is unchanged",()=>{
  const preview=buildAuditPreview(
    "https://example.com/",
    {Performance:90},
    [],
    "https://example.com/"
  );
  if(preview.redirected!==false||preview.audited_url!==preview.url) {
    throw new Error("An unchanged audited URL was incorrectly labelled as a redirect.");
  }
});
