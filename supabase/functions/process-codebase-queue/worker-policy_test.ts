import { timingSafeEqual } from "./worker-policy.ts";

Deno.test("background worker accepts only its exact configured token",()=>{
  if(!timingSafeEqual("a".repeat(72),"a".repeat(72)))throw new Error("Matching worker token rejected.");
  if(timingSafeEqual("a".repeat(72),"b".repeat(72)))throw new Error("Wrong worker token accepted.");
  if(timingSafeEqual("",""))throw new Error("Empty worker token accepted.");
  if(timingSafeEqual("abc","abcd"))throw new Error("Different-length worker token accepted.");
});
