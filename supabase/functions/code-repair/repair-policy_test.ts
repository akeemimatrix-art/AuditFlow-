import {
  patchReducesTargetIssue,
  validateGeneratedCodePatch,
  type SecurityIssue
} from "./repair-policy.ts";

const issue: SecurityIssue = {
  id: 3, path: "src/app.js", title: "Dynamic code execution", line: 12,
  code: "const result = eval(input);"
};

Deno.test("patch candidate must belong to the exact finding and source context",()=>{
  const valid=validateGeneratedCodePatch({
    id:3,path:"src/app.js",original:"eval(input)",replacement:"JSON.parse(input)",
    reason:"Avoid evaluating untrusted source text."
  },issue);
  if(!valid.ok)throw new Error("Valid patch was rejected: "+valid.reason);
  const wrongPath=validateGeneratedCodePatch({
    id:3,path:"src/other.js",original:"eval(input)",replacement:"JSON.parse(input)",reason:"x"
  },issue);
  if(wrongPath.ok)throw new Error("Patch for another file was accepted.");
  const outside=validateGeneratedCodePatch({
    id:3,path:"src/app.js",original:"someOtherFunction()",replacement:"safe()",reason:"x"
  },issue);
  if(outside.ok)throw new Error("Patch outside the finding context was accepted.");
});

Deno.test("secret findings and oversized/empty patches are never auto-patched",()=>{
  const secret={...issue,secret:true};
  const candidate={id:3,path:"src/app.js",original:"eval(input)",replacement:"safe(input)",reason:"safe"};
  if(validateGeneratedCodePatch(candidate,secret).ok)throw new Error("Secret finding accepted an AI patch.");
  for(const patch of [
    {...candidate,original:""},
    {...candidate,replacement:""},
    {...candidate,original:"x".repeat(2001)},
    {...candidate,replacement:"x".repeat(2001)}
  ]){
    if(validateGeneratedCodePatch(patch,issue).ok)throw new Error("Invalid patch accepted.");
  }
});

Deno.test("a patch must reduce its target finding and introduce no new finding",()=>{
  const second:SecurityIssue={id:4,path:"src/app.js",title:"Raw HTML injection point",line:18};
  if(!patchReducesTargetIssue([issue,second],[second],issue))throw new Error("Resolved target issue not recognized.");
  if(patchReducesTargetIssue([issue],[issue],issue))throw new Error("Unresolved target issue was accepted.");
  if(patchReducesTargetIssue([issue],[{...second},{...second}],issue))throw new Error("New finding was accepted.");
});
