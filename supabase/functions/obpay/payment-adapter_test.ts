import { lookupObPayTransaction } from "./payment-adapter.ts";

const order = {
  reference: "AF_ORDER/123",
  amount: 19000,
  currency: "UGX"
};

Deno.test("ObPay lookup uses the exact transaction endpoint and bearer auth", async () => {
  let capturedUrl = "";
  let capturedAuthorization = "";
  const result = await lookupObPayTransaction(order,"test-secret","https://obpay.online/api/public/v1",
    async (url,init) => {
      capturedUrl = String(url);
      capturedAuthorization = new Headers(init?.headers).get("Authorization") || "";
      return Response.json({
        success:true,
        data:{ reference:order.reference,amount:"19000",currency:"UGX",status:"success" }
      });
    });
  if(capturedUrl!=="https://obpay.online/api/public/v1/transactions/AF_ORDER%2F123") {
    throw new Error("Unexpected ObPay lookup URL: "+capturedUrl);
  }
  if(capturedAuthorization!=="Bearer test-secret")throw new Error("ObPay bearer credential was not sent.");
  if(!result.paid||!result.matches)throw new Error("Exact confirmed transaction was not accepted.");
});

Deno.test("ObPay status lookup fails closed when the provider is unavailable",async()=>{
  const unavailable=await lookupObPayTransaction(order,"key","https://obpay.online/api/public/v1",
    async()=>{throw new Error("network timeout");});
  if(unavailable.paid||unavailable.failed||unavailable.reason!=="provider_unavailable") {
    throw new Error("Network failure was not left unfulfilled.");
  }
  const rejected=await lookupObPayTransaction(order,"key","https://obpay.online/api/public/v1",
    async()=>new Response("unavailable",{status:503}));
  if(rejected.paid||rejected.failed||rejected.reason!=="provider_unavailable") {
    throw new Error("Provider HTTP failure was not left unfulfilled.");
  }
});

Deno.test("malformed provider response and mismatched order cannot grant access",async()=>{
  const invalid=await lookupObPayTransaction(order,"key","https://obpay.online/api/public/v1",
    async()=>new Response("{not json",{status:200}));
  if(invalid.paid||invalid.reason!=="invalid_response")throw new Error("Invalid provider JSON was accepted.");

  const mismatch=await lookupObPayTransaction(order,"key","https://obpay.online/api/public/v1",
    async()=>Response.json({
      success:true,
      data:{reference:"OTHER",amount:19000,currency:"UGX",status:"success"}
    }));
  if(mismatch.paid||mismatch.matches||mismatch.reason!=="reference_mismatch") {
    throw new Error("Mismatched ObPay order was accepted.");
  }
});

Deno.test("missing API configuration never verifies a payment",async()=>{
  const result=await lookupObPayTransaction(order,"","https://obpay.online/api/public/v1");
  if(result.paid||result.reason!=="provider_unavailable")throw new Error("Missing API key was not rejected.");
});
