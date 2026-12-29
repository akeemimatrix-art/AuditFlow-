export type PageSpeedFailure = { code:string; message:string };

export function classifyPageSpeedFailure(status:number, responseText:string):PageSpeedFailure {
  const body=String(responseText||"").slice(0,6000);
  if(/API_KEY_INVALID|API key not valid|invalid api key/i.test(body)){
    return {code:"PAGESPEED_API_KEY_INVALID",message:"The PageSpeed API key is not valid. Please contact support."};
  }
  if(/SERVICE_DISABLED|has not been used|API is disabled/i.test(body)){
    return {code:"PAGESPEED_API_DISABLED",message:"The PageSpeed Insights API is not enabled for the configured Google project. Please contact support."};
  }
  if(/API_KEY_(?:HTTP_REFERRER|IP_ADDRESS|SERVICE)_BLOCKED|requests from this (?:referer|IP)|API key restrictions/i.test(body)){
    return {code:"PAGESPEED_API_KEY_RESTRICTED",message:"The PageSpeed API key restrictions block server requests. Please contact support."};
  }
  if(status===429||/quota exceeded|rate limit|too many requests/i.test(body)){
    return {code:"PAGESPEED_RATE_LIMITED",message:"Google PageSpeed is rate-limiting requests. Please try again shortly."};
  }
  if(status>=500){
    return {code:"PAGESPEED_PROVIDER_UNAVAILABLE",message:"Google PageSpeed is temporarily unavailable. Please try again shortly."};
  }
  if(status===400||status===403){
    return {code:"PAGESPEED_REQUEST_REJECTED",message:"Google could not analyse that public website. Check that its address is correct and opens without signing in."};
  }
  return {code:"PAGESPEED_HTTP_ERROR",message:"Google PageSpeed could not complete the website audit. Please try again."};
}

export function safeFailureDiagnostics(stage:string, message:string, apiKey=""):{
  stage:string; code:string; message:string
} {
  const normalizedStage=String(stage||"unknown")
    .replace(/[^a-z0-9 _-]/gi,"")
    .slice(0,80)||"unknown";
  const rawMessage=String(message||"The website audit failed.");
  const safeMessage=(apiKey ? rawMessage.replaceAll(apiKey,"[redacted]") : rawMessage)
    .replace(/Bearer\\s+[A-Za-z0-9._-]+/gi,"Bearer [redacted]")
    .replace(/(?:AIza)[A-Za-z0-9_-]{20,}/g,"[redacted]")
    .slice(0,500);
  const code=normalizedStage.toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^_|_$/g,"")+"_FAILED";
  return {stage:normalizedStage,code:code.slice(0,80),message:safeMessage};
}


export function classifyPageSpeedTransportFailure(error:unknown):PageSpeedFailure {
  const name=String((error as any)?.name??"");
  if(name==="TimeoutError"||name==="AbortError"||/deadline|timed out/i.test(String((error as any)?.message??""))){
    return {code:"PAGESPEED_TIMEOUT",message:"Google PageSpeed took too long to analyse this site. Please retry shortly."};
  }
  return {code:"PAGESPEED_CONNECTION_FAILED",message:"AuditFlow could not connect to Google PageSpeed. Please retry shortly."};
}
