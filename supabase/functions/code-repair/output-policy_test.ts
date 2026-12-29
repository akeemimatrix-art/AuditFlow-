import { classifyRepairOutputAction } from "./output-policy.ts";

Deno.test("a live pending output resumes settlement and a live charged output is reused",()=>{
  const future=new Date(Date.now()+60_000).toISOString();
  if(classifyRepairOutputAction(future,false)!=="resume_or_sign")throw new Error("Live pending output should resume settlement.");
  if(classifyRepairOutputAction(future,true)!=="resume_or_sign")throw new Error("Live charged output should be reused.");
});
Deno.test("expired charged outputs cannot be regenerated under the same idempotency key",()=>{
  const past=new Date(Date.now()-60_000).toISOString();
  if(classifyRepairOutputAction(past,true)!=="expired_charged")throw new Error("Expired charged output was not protected.");
  if(classifyRepairOutputAction(past,false)!=="expired_unpaid")throw new Error("Expired unpaid output should be removable and retryable.");
});
Deno.test("invalid expiry values fail closed according to charge state",()=>{
  if(classifyRepairOutputAction("invalid",true)!=="expired_charged")throw new Error("Invalid charged output expiry should fail closed.");
  if(classifyRepairOutputAction("invalid",false)!=="expired_unpaid")throw new Error("Invalid unpaid output expiry should be removable.");
});
