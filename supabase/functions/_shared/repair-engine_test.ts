import { applyExactPatch, validateSourceSyntax } from "./repair-engine.ts";

Deno.test("exact patch applies only a uniquely matching source fragment",()=>{
  const source="const value = dangerous(input);\nconsole.log(value);\n";
  const result=applyExactPatch(source,{
    original:"dangerous(input)",
    replacement:"safe(input)"
  });
  if(!result.ok||!result.source.includes("safe(input)"))throw new Error("Unique exact patch was not applied.");
});

Deno.test("exact patch rejects missing or ambiguous source fragments",()=>{
  const missing=applyExactPatch("const a = 1;",{original:"const b = 2;",replacement:"const b = 3;"});
  if(missing.ok||missing.reason!=="missing_original")throw new Error("Missing original code was accepted.");
  const ambiguous=applyExactPatch("x();\nx();",{original:"x();",replacement:"y();"});
  if(ambiguous.ok||ambiguous.reason!=="ambiguous_original")throw new Error("Ambiguous source patch was accepted.");
});

Deno.test("exact patch rejects empty, identical and oversized changes",()=>{
  for(const patch of [
    {original:"",replacement:"x"},
    {original:"x",replacement:"x"},
    {original:"x".repeat(12001),replacement:"y"}
  ]){
    const result=applyExactPatch("x".repeat(12002),patch);
    if(result.ok)throw new Error("Invalid patch was accepted.");
  }
});

Deno.test("JavaScript, TypeScript, JSX and TSX are parse-checked without execution",()=>{
  const examples=[
    ["src/a.js","const x = 1;"],
    ["src/a.ts","const x: number = 1;"],
    ["src/a.jsx","export default () => <div />;"],
    ["src/a.tsx","type Props = { title: string }; const View = (p: Props) => <h1>{p.title}</h1>;"]
  ] as const;
  for(const [file,source] of examples){
    const result=validateSourceSyntax(file,source);
    if(!result.ok)throw new Error(file+" should parse: "+JSON.stringify(result));
  }
});

Deno.test("syntax validation rejects malformed syntax and does not claim runtime tests",()=>{
  const invalid=validateSourceSyntax("src/app.ts","const = ;");
  if(invalid.ok||invalid.diagnostics.length===0)throw new Error("Malformed TypeScript passed syntax validation.");
  const unsupported=validateSourceSyntax("src/server.py","print('not parsed')");
  if(unsupported.ok||unsupported.diagnostics[0]!=="unsupported_file_type")throw new Error("Unsupported file type was claimed as validated.");
});
