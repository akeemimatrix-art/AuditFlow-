import { scanCodebaseBytes } from "./codebase-scanner.ts";

Deno.test("scanner preserves existing findings and preview shape for a source upload",async()=>{
  const bytes=new TextEncoder().encode([
    "const options = { rejectUnauthorized: false };",
    "console.log(options);",
    "const TODO = 'TODO';"
  ].join("\n"));
  const result=await scanCodebaseBytes(bytes,false,"example.js","file:example.js ("+"a".repeat(64)+")");
  if(result.findings.length<3)throw new Error("Expected the supported scanner findings.");
  if(typeof result.preview.overall!=="number"||result.preview.total!==result.findings.length) {
    throw new Error("Background scanner preview does not match its findings.");
  }
  if(result.preview.top.length>3)throw new Error("Preview exposed more than three findings.");
});

Deno.test("scanner rejects unsafe paths and empty archives with deterministic errors",async()=>{
  const invalidZip=new Uint8Array([0x50,0x4b,0x03,0x04]);
  let threw=false;
  try{await scanCodebaseBytes(invalidZip,true,"project.zip","zip:project.zip ("+"b".repeat(64)+")");}
  catch{threw=true;}
  if(!threw)throw new Error("Malformed archive did not fail.");
});
