import {
  classifyDeveloperApiUsage,
  DEVELOPER_API_DAILY_LIMIT
} from "./rate-limit.ts";

Deno.test("Developer API allows requests up to the published daily limit",()=>{
  if(classifyDeveloperApiUsage(1,false)!=="allow")throw new Error("First API request was rejected.");
  if(classifyDeveloperApiUsage(120,false)!=="allow")throw new Error("The 120th API request was rejected.");
});
Deno.test("Developer API rejects requests after the daily limit",()=>{
  if(classifyDeveloperApiUsage(121,false)!=="rate_limited")throw new Error("The 121st request was not rate limited.");
  if(DEVELOPER_API_DAILY_LIMIT!==120)throw new Error("Advertised daily limit changed unexpectedly.");
});
Deno.test("Developer API fails closed when its counter cannot be verified",()=>{
  for(const [count,error] of [[0,false],[null,false],["2",false],[NaN,false],[3,true]] as const){
    if(classifyDeveloperApiUsage(count,error)!=="unavailable")throw new Error("Invalid counter state was not rejected.");
  }
});
