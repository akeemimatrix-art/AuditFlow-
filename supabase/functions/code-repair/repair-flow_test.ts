import { scan } from "../suggest-fixes/core.js";
import { applyExactPatch, validateSourceSyntax } from "../_shared/repair-engine.ts";
import {
  patchReducesTargetIssue,
  validateGeneratedCodePatch,
  type SecurityIssue
} from "./repair-policy.ts";

Deno.test("scanner finding flows through exact patch, syntax check and clean security re-scan",()=>{
  const original='const options = { rejectUnauthorized: false };\nexport default options;\n';
  const beforeFiles={"src/client.js":original};
  const before=scan(beforeFiles) as SecurityIssue[];
  const target=before.find(issue=>issue.title==="TLS certificate checks disabled");
  if(!target)throw new Error("Expected TLS verification finding was not detected.");

  const candidate={
    id:target.id,
    path:target.path,
    original:"rejectUnauthorized: false",
    replacement:"rejectUnauthorized: true",
    reason:"Restore TLS certificate validation."
  };
  const accepted=validateGeneratedCodePatch(candidate,target);
  if(!accepted.ok)throw new Error("Valid finding-scoped patch was rejected: "+accepted.reason);

  const patched=applyExactPatch(original,{
    original:accepted.patch.original,
    replacement:accepted.patch.replacement
  });
  if(!patched.ok)throw new Error("Exact patch could not be applied.");

  const syntax=validateSourceSyntax(target.path,patched.source);
  if(!syntax.ok)throw new Error("Patched JavaScript failed syntax parsing.");

  const after=scan({"src/client.js":patched.source}) as SecurityIssue[];
  if(!patchReducesTargetIssue(before,after,target))throw new Error("Security re-scan did not confirm that the target issue was reduced.");
  if(after.some(issue=>issue.title==="TLS certificate checks disabled"))throw new Error("TLS verification finding remains after the patch.");
});
