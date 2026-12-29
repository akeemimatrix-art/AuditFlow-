import { createRuleFindingBridge } from "./rule-bridge.ts";

Deno.test("the codebase rule bridge forwards rule metadata into the persisted finding adder",()=>{
  let captured: unknown[] | null = null;
  const metadata = {
    rule_id:"UI-04",pack:"UI Polish",description:"Justified copy was found.",
    severity:"medium" as const,detection:"deterministic" as const,
    auto_fix_allowed:false,remediation:"Prefer left-aligned body copy.",rule_version:"1.0.0"
  };
  const bridge=createRuleFindingBridge((...args)=>{captured=args;},()=>false);
  bridge("UI Polish",8,"Justified body copy","styles.css",12,"text-align: justify",metadata);
  if(!captured||captured[6]!==metadata)throw new Error("Rule metadata was dropped by the bridge.");
});

Deno.test("the codebase rule bridge redacts sensitive evidence but retains metadata",()=>{
  let captured: unknown[] | null = null;
  const metadata = {rule_id:"UI-04",pack:"UI Polish",description:"x",severity:"low" as const,
    detection:"heuristic" as const,auto_fix_allowed:false,remediation:"Review.",rule_version:"1.0.0"};
  const bridge=createRuleFindingBridge((...args)=>{captured=args;},snippet=>snippet.includes("SECRET"));
  bridge("UI Polish",4,"Example","styles.css",1,"SECRET should not be persisted",metadata);
  if(!captured||captured[5]!=="[redacted]"||captured[6]!==metadata) {
    throw new Error("Sensitive evidence was not redacted or metadata was lost.");
  }
});
