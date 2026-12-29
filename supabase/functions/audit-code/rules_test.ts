import { inspectRuleCoverage, packChecks, RULE_DEFINITIONS } from "./rules.ts";

Deno.test("the three rule packs contain exactly 47 unique rules", () => {
  const coverage = inspectRuleCoverage();
  if (coverage.total !== 47 || coverage.unique !== 47) throw new Error("Expected 47 unique rules; received " + JSON.stringify(coverage));
  if (coverage.byPack.ui !== 18 || coverage.byPack.legal !== 20 || coverage.byPack.ux !== 9) {
    throw new Error("Rule pack counts do not match the product specification: " + JSON.stringify(coverage.byPack));
  }
});

Deno.test("every rule has evidence metadata and safe manual-review defaults", () => {
  for (const item of RULE_DEFINITIONS) {
    if (!item.rule_id || !item.title || !item.description || !item.detection_method || !item.remediation) {
      throw new Error("Incomplete rule definition: " + item.rule_id);
    }
    if (item.auto_fix_allowed !== false) {
      throw new Error("A rule must not auto-fix by default: " + item.rule_id);
    }
    if (!["deterministic", "heuristic"].includes(item.detection)) {
      throw new Error("Unknown detection type: " + item.rule_id);
    }
  }
});

Deno.test("frontend checks emit structured findings including missing image alt text", () => {
  const findings: Array<{ id: string; pack: string; detection: string; remediation: string }> = [];
  const packs = packChecks({
    "index.html": '<html><head><title>Demo</title></head><body><nav><a href="/">Home</a></nav><h1>Demo</h1><img src="hero.jpg"><form><input type="email"></form></body></html>',
    "styles.css": "button { height: 32px; color: #888; }"
  }, (_category, _penalty, _title, _path, _line, _snippet, metadata) => {
    if (metadata) findings.push({
      id: metadata.rule_id,
      pack: metadata.pack,
      detection: metadata.detection,
      remediation: metadata.remediation
    });
  });

  if (packs.length !== 3) throw new Error("Expected all three frontend packs to run.");
  if (!findings.some(item => item.id === "LC-13")) throw new Error("Missing-alt deterministic rule did not fire.");
  if (!findings.some(item => item.id === "UI-01")) throw new Error("Missing application icon rule did not fire.");
  if (!findings.some(item => item.id === "UX-03" && item.detection === "heuristic")) {
    throw new Error("Small tap-target heuristic did not fire or was not labelled as a heuristic.");
  }
  if (findings.some(item => !item.remediation)) throw new Error("A finding was missing remediation guidance.");
});

Deno.test("backend-only source files do not receive irrelevant frontend rule packs", () => {
  const findings: string[] = [];
  const packs = packChecks({ "worker.py": "def run():\n    return True\n" }, (_category, _penalty, _title, _path, _line, _snippet, metadata) => {
    if (metadata) findings.push(metadata.rule_id);
  });
  if (packs.length !== 0 || findings.length !== 0) throw new Error("Frontend rules unexpectedly ran on a backend-only Python file.");
});
