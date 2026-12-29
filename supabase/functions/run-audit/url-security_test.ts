import {
  isPublicUnicastAddress,
  readTextBodyLimited,
  validatePublicHttpUrl
} from "./url-security.ts";

Deno.test("private, loopback, link-local, reserved and metadata IPs are rejected",()=>{
  const blocked=[
    "127.0.0.1","10.0.0.1","172.16.0.1","192.168.1.1",
    "169.254.169.254","100.64.0.1","0.0.0.0","224.0.0.1",
    "192.0.2.1","198.51.100.1","203.0.113.1",
    "::","::1","fc00::1","fd00::1","fe80::1","ff02::1","2001:db8::1"
  ];
  for(const address of blocked)if(isPublicUnicastAddress(address))throw new Error("Non-public IP accepted: "+address);
  for(const address of ["8.8.8.8","1.1.1.1","2606:4700:4700::1111"]) {
    if(!isPublicUnicastAddress(address))throw new Error("Public IP rejected: "+address);
  }
});

Deno.test("URL schemes, ports, userinfo, local and metadata hostnames are rejected",async()=>{
  const cases=[
    "file:///etc/passwd",
    "ftp://example.com",
    "https://user:pass@example.com/",
    "https://example.com:8080/",
    "http://localhost/",
    "http://sub.localhost/",
    "http://metadata.google.internal/",
    "http://instance-data/",
    "http://private.internal/",
    "http://printer.local/",
    "http://example.test/",
    "http://example.onion/"
  ];
  for(const url of cases){
    const result=await validatePublicHttpUrl(url,async()=>["93.184.216.34"]);
    if(result.ok)throw new Error("Unsafe URL accepted: "+url);
  }
});

Deno.test("only public A and AAAA DNS answers are accepted",async()=>{
  const publicResolver=async(_host:string,type:"A"|"AAAA")=>
    type==="A"?["93.184.216.34"]:["2606:4700:4700::1111"];
  const valid=await validatePublicHttpUrl("https://example.com/path",publicResolver);
  if(!valid.ok||valid.addresses.length!==2)throw new Error("Public DNS answers were not accepted.");

  const mixedResolver=async(_host:string,type:"A"|"AAAA")=>
    type==="A"?["93.184.216.34"]:["fd00::1"];
  const mixed=await validatePublicHttpUrl("https://example.com/",mixedResolver);
  if(mixed.ok||mixed.code!=="URL_DNS_NON_PUBLIC_ADDRESS")throw new Error("Mixed public/private DNS set was accepted.");

  const failed=await validatePublicHttpUrl("https://example.com/",async()=>{throw new Error("NXDOMAIN");});
  if(failed.ok||failed.code!=="URL_DNS_RESOLUTION_FAILED")throw new Error("Unresolvable host did not fail closed.");
});

Deno.test("public IP literals are allowed but private IP literals are rejected",async()=>{
  const publicIp=await validatePublicHttpUrl("https://8.8.8.8/");
  if(!publicIp.ok)throw new Error("Public IP literal was rejected.");
  const privateIp=await validatePublicHttpUrl("http://192.168.0.1/");
  if(privateIp.ok)throw new Error("Private IP literal was accepted.");
});

Deno.test("PageSpeed response body is bounded by declared and streamed size",async()=>{
  const oversizedHeader=new Response("{}",{headers:{"content-length":"6000000"}});
  let rejected=false;
  try{await readTextBodyLimited(oversizedHeader,5_000_000);}catch(e){rejected=String(e).includes("response_too_large");}
  if(!rejected)throw new Error("Oversized content-length was accepted.");

  const valid=new Response('{"ok":true}',{headers:{"content-type":"application/json"}});
  if(await readTextBodyLimited(valid,100)!=='{"ok":true}')throw new Error("Valid bounded body was not read.");
});
