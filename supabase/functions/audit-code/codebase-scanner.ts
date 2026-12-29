import { unzipSync, strFromU8 } from "npm:fflate@0.8.3";
import { packChecks } from "./rules.ts";
import { createRuleFindingBridge } from "./rule-bridge.ts";
import {
  classifySensitiveZipPath,
  isIgnoredZipPath,
  isSafeZipEntryAttributes,
  isSupportedAuditPath,
  maxBytesForAuditPath,
  normalizeZipEntryPath,
  MAX_ARCHIVE_ENTRIES,
  MAX_ANALYSED_FILES,
  MAX_EXPANDED_BYTES
} from "./zip-safety.ts";

export type CodebaseScanResult = {
  preview: {
    url: string;
    overall: number;
    scores: Record<string, number>;
    total: number;
    top: Array<{ title: string; value: string }>;
  };
  findings: any[];
};

const rules: [string, number, string, RegExp][] = [
  ["Security",25,"Private key in source",/-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["Security",25,"Cloud or API key in source",/AKIA[0-9A-Z]{16}|sk_live_[0-9a-zA-Z]{16,}|whsec_\w{20,}|AIza[\w-]{35}|gsk_\w{30,}|ghp_\w{36}|sb_secret_[\w-]{20,}/],
  ["Security",15,"Possible hard-coded password or token",/(password|passwd|secret|api_?key|token)["']?\s*[:=]\s*["'][^"'\s]{8,}["']/i],
  ["Security",15,"SQL built from variables",/\b(SELECT .+ FROM|INSERT INTO|UPDATE \w+ SET|DELETE FROM)\b.*(\$\{|["']\s*\+)/i],
  ["Security",10,"Dynamic code execution",/\beval\s*\(|new Function\s*\(|shell\s*=\s*True/],
  ["Security",10,"TLS certificate checks disabled",/rejectUnauthorized\s*:\s*false|verify\s*=\s*False/],
  ["Security",5,"Raw HTML injection point",/\.innerHTML\s*\+?=|dangerouslySetInnerHTML/],
  ["Maintainability",2,"Unfinished TODO or FIXME",/\b(TODO|FIXME)\b/],
  ["Maintainability",1,"Debug logging left in",/console\.log\(/]
];
const secretRules = rules.slice(0,3).map(rule=>rule[3]);
const wanted = /\.(js|jsx|ts|tsx|mjs|cjs|py|php|rb|go|java|kt|swift|dart|cs|rs|sql|html|css|scss|vue|svelte|json|ya?ml|toml)$|(^|\/)requirements\.txt$/i;

export async function scanCodebaseBytes(
  bytes: Uint8Array,
  isZip: boolean,
  safeName: string,
  cacheKey: string
): Promise<CodebaseScanResult> {
  let total=0, files=0, seenEntries=0, archiveRejected="";
  const sensitiveFiles:Array<{path:string;kind:string}>=[];
  const seenPaths=new Set<string>();
  const entries = isZip
    ? unzipSync(bytes,{filter:(entry)=>{
        seenEntries++;
        if(seenEntries>MAX_ARCHIVE_ENTRIES){
          archiveRejected="The ZIP contains too many entries. Limit it to 1,000 files and folders.";
          return false;
        }
        const safePath=normalizeZipEntryPath(entry.name);
        if(!safePath.ok){
          archiveRejected="The ZIP contains an unsafe path ("+safePath.reason+"). Rebuild the archive using normal relative project paths.";
          return false;
        }
        const path=safePath.path;
        if(seenPaths.has(path)){
          archiveRejected="The ZIP contains duplicate paths. Rebuild it so every file has a unique path.";
          return false;
        }
        seenPaths.add(path);
        const entryAttributes=(entry as unknown as {attrs?:number}).attrs;
        if(!isSafeZipEntryAttributes(entryAttributes)){
          archiveRejected="The ZIP contains a symbolic link or special filesystem entry. Remove it and upload a regular project archive.";
          return false;
        }
        const sensitiveKind=classifySensitiveZipPath(path);
        if(sensitiveKind){
          if(sensitiveFiles.length<20)sensitiveFiles.push({path,kind:sensitiveKind});
          return false;
        }
        if(isIgnoredZipPath(path)||!isSupportedAuditPath(path)||!wanted.test(path))return false;
        const limit=maxBytesForAuditPath(path);
        if(!Number.isSafeInteger(entry.originalSize)||entry.originalSize<0){
          archiveRejected="The ZIP contains invalid file-size metadata.";
          return false;
        }
        if(entry.originalSize>limit){
          archiveRejected="A supported source file exceeds the per-file analysis limit ("+Math.round(limit/1024)+" KB). Exclude large generated files and retry.";
          return false;
        }
        if(files>=MAX_ANALYSED_FILES){
          archiveRejected="The ZIP contains more than 500 supported source files. Exclude generated/vendor files and retry.";
          return false;
        }
        if(total+entry.originalSize>MAX_EXPANDED_BYTES){
          archiveRejected="The ZIP expands beyond the 8 MB source-analysis limit. Exclude generated/vendor files and retry.";
          return false;
        }
        if(entry.originalSize>1_000_000&&entry.originalSize/Math.max(1,entry.size)>1000){
          archiveRejected="The ZIP contains an unusually compressed entry. Rebuild it and retry.";
          return false;
        }
        files++;
        total+=entry.originalSize;
        return true;
      }})
    : (()=>{files=1;total=bytes.length;return {["upload/"+safeName]:bytes};})();
  if(archiveRejected)throw new Error(archiveRejected);
  if(!files)throw new Error("No readable source files were found in the upload. Include supported source files and exclude credentials, build output and vendor folders.");

  const found=new Map<string,any>();
  const add=(
    category:string,penalty:number,title:string,path:string,line:number,snippet:string,
    metadata?:{
      rule_id:string;pack:string;description:string;severity:"low"|"medium"|"high";
      detection:"deterministic"|"heuristic";auto_fix_allowed:boolean;remediation:string;rule_version:string
    }
  )=>{
    const key=metadata?.rule_id||title;
    const finding=found.get(key)??{
      category,penalty,title,count:0,value:path+":"+line,
      description:category+" check: "+title+".",details:{items:[]}
    };
    finding.count++;
    if(metadata){
      finding.rule_id=metadata.rule_id;
      finding.pack=metadata.pack;
      finding.severity=metadata.severity;
      finding.detection=metadata.detection;
      finding.auto_fix_allowed=metadata.auto_fix_allowed;
      finding.remediation=metadata.remediation;
      finding.rule_version=metadata.rule_version;
      finding.description=metadata.description;
    }
    if(finding.details.items.length<3)finding.details.items.push({file:path,line,snippet});
    found.set(key,finding);
  };

  sensitiveFiles.forEach(({path,kind})=>{
    const title=kind==="environment file"?"Environment file included in the upload":
      kind==="private key"?"Private key file included in the upload":
      "Credential file included in the upload";
    add("Security",25,title,path,1,"[file excluded; contents not read]");
  });

  const deps:Array<{package:{name:string;ecosystem:string};version:string}>=[];
  const texts:Record<string,string>={};
  for(const [path,data] of Object.entries(entries)){
    const text=strFromU8(data);
    texts[path]=text;
    if(/package-lock\.json$/.test(path)){
      try{
        for(const [key,value] of Object.entries<any>(JSON.parse(text).packages??{})){
          if(key&&value.version)deps.push({package:{name:key.split("node_modules/").pop()!,ecosystem:"npm"},version:value.version});
        }
      }catch{/* unreadable lock file */}
      continue;
    }
    if(/requirements\.txt$/.test(path)){
      for(const m of text.matchAll(/^([\w.-]+)==([\w.]+)/gm)){
        deps.push({package:{name:m[1],ecosystem:"PyPI"},version:m[2]});
      }
    }
    const lines=text.split("\n");
    if(lines.length>500&&!/\.(json|ya?ml)$/.test(path)){
      add("Maintainability",3,"Very large source file",path,1,lines.length+" lines");
    }
    lines.forEach((line,index)=>{
      if(line.length>1000)return;
      const snippet=secretRules.some(rule=>rule.test(line))?"[redacted]":line.trim().slice(0,160);
      for(const [category,penalty,title,pattern] of rules){
        if(pattern.test(line))add(category,penalty,title,path,index+1,snippet);
      }
    });
  }

  const packs=packChecks(texts,createRuleFindingBridge(add,(snippet)=>secretRules.some(rule=>rule.test(snippet))));
  let depsChecked=false;
  if(deps.length){
    const response=await fetch("https://api.osv.dev/v1/querybatch",{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({queries:deps.slice(0,800)}),
      signal:AbortSignal.timeout(30000)
    }).catch(()=>null);
    if(response?.ok){
      depsChecked=true;
      const {results}=await response.json();
      results.forEach((result:any,index:number)=>{
        if(!result.vulns?.length)return;
        const dep=deps[index];
        add("Dependencies",10,"Vulnerable package: "+dep.package.name+"@"+dep.version,
          dep.package.name,1,result.vulns.slice(0,3).map((item:any)=>item.id).join(", "));
      });
    }
  }

  const findings=[...found.values()].sort((left,right)=>right.penalty-left.penalty);
  const score=(category:string)=>Math.max(0,100-findings
    .filter(finding=>finding.category===category)
    .reduce((sum,finding)=>sum+finding.penalty*Math.min(finding.count,3),0));
  const scores:Record<string,number>={
    Security:score("Security"),
    Maintainability:score("Maintainability")
  };
  if(depsChecked)scores.Dependencies=score("Dependencies");
  for(const category of packs)scores[category]=score(category);
  const values=Object.values(scores);
  const preview={
    url:cacheKey,
    overall:Math.round(values.reduce((sum,value)=>sum+value,0)/values.length),
    scores,
    total:findings.length,
    top:findings.slice(0,3).map(finding=>({title:finding.title,value:finding.value}))
  };
  return {preview,findings};
}
