import { classifyPageSpeedFailure, classifyPageSpeedTransportFailure, safeFailureDiagnostics } from "./diagnostics.ts";

Deno.test("PageSpeed API key failures are classified without exposing provider text",()=>{
  const result=classifyPageSpeedFailure(400,'{"error":{"status":"PERMISSION_DENIED","message":"API key not valid. Key=AIzaEXAMPLESECRET"}}');
  if(result.code!=="PAGESPEED_API_KEY_INVALID")throw new Error("Invalid key was not classified.");
  if(/AIzaEXAMPLESECRET/.test(result.message))throw new Error("Raw provider content leaked into the customer message.");
});
Deno.test("disabled API and restricted server keys have distinct diagnostic codes",()=>{
  if(classifyPageSpeedFailure(403,"SERVICE_DISABLED: API is disabled").code!=="PAGESPEED_API_DISABLED")throw new Error("Disabled API was not classified.");
  if(classifyPageSpeedFailure(403,"API_KEY_IP_ADDRESS_BLOCKED").code!=="PAGESPEED_API_KEY_RESTRICTED")throw new Error("Restricted key was not classified.");
});
Deno.test("rate limits and upstream outages receive recoverable classifications",()=>{
  if(classifyPageSpeedFailure(429,"quota exceeded").code!=="PAGESPEED_RATE_LIMITED")throw new Error("Rate limit was not classified.");
  if(classifyPageSpeedFailure(503,"upstream unavailable").code!=="PAGESPEED_PROVIDER_UNAVAILABLE")throw new Error("Provider outage was not classified.");
});
Deno.test("safe diagnostics redact API keys and bearer tokens and bound lengths",()=>{
  const result=safeFailureDiagnostics("PageSpeed request","failed with API key SECRET123 and Bearer abc.def.ghi");
  if(result.code!=="PAGESPEED_REQUEST_FAILED")throw new Error("Unexpected diagnostic code.");
  if(/SECRET123|abc\.def\.ghi/.test(result.message))throw new Error("Credential was not redacted.");
  if(!result.message.startsWith("failed with API key [redacted] and Bearer [redacted]")) throw new Error("Safe diagnostics were not preserved as readable text.");
  const keyResult=safeFailureDiagnostics("PageSpeed request","API key SECRET123 was rejected","SECRET123");
  if(keyResult.message.includes("SECRET123")||!keyResult.message.includes("[redacted]")) throw new Error("Configured PageSpeed API key was not redacted.");
  if(result.message.length>500||result.stage.length>80||result.code.length>80)throw new Error("Diagnostic field exceeded its allowed length.");
});

Deno.test("PageSpeed network errors are classified separately from API HTTP errors",()=>{
  const timeout=classifyPageSpeedTransportFailure({name:"TimeoutError",message:"The operation timed out"});
  if(timeout.code!=="PAGESPEED_TIMEOUT")throw new Error("Timeout was not classified.");
  const connection=classifyPageSpeedTransportFailure(new TypeError("fetch failed"));
  if(connection.code!=="PAGESPEED_CONNECTION_FAILED")throw new Error("Connection failure was not classified.");
});
