import { applyFixes, findGaps } from "./core.js";

Deno.test("AI repair detects the supported HTML accessibility gaps",()=>{
  const page='<html><head></head><body><img src="hero.jpg"><form><input id="email" type="email"></form></body></html>';
  const gaps=findGaps({"index.html":page});
  for(const kind of ["lang","title","alt","label"]){
    if(!gaps.some(item=>item.kind===kind))throw new Error("Expected a "+kind+" gap.");
  }
});

Deno.test("AI repair inserts only reviewed text and the result passes its own gap check",()=>{
  const original='<html><head></head><body><img src="hero.jpg"><form><input id="email" type="email"></form></body></html>';
  const pages={"index.html":original};
  const gaps=findGaps(pages);
  const answers=new Map<number,string>();
  for(const gap of gaps){
    answers.set(gap.id,gap.kind==="lang"?"en":gap.kind==="title"?"Project home":gap.kind==="alt"?"": "Email address & contact");
  }
  const result=applyFixes(pages,gaps,answers);
  if(result.changes.length!==gaps.length)throw new Error("Not every supplied repair answer was applied.");
  if(findGaps(result.pages).length!==0)throw new Error("The repaired page still contains supported gaps.");
  if(result.pages["index.html"].includes('Email address &amp; contact')!==true)throw new Error("Inserted attribute text was not HTML-escaped.");
  if(pages["index.html"]!==original)throw new Error("Original page object was mutated.");
});

Deno.test("AI repair leaves unresolved gaps unchanged",()=>{
  const page='<html><head></head><body><img src="unknown.jpg"></body></html>';
  const gaps=findGaps({"index.html":page});
  const result=applyFixes({"index.html":page},gaps,new Map());
  if(result.changes.length!==0||result.pages["index.html"]!==page)throw new Error("An unanswered repair was applied.");
});
