const SECRET = /-----BEGIN [A-Z ]*PRIVATE KEY-----|AKIA[0-9A-Z]{16}|sk_(live|test)_\w{16,}|whsec_\w{16,}|AIza[\w-]{35}|gsk_\w{30,}|ghp_\w{36}|sb_secret_[\w-]{16,}|eyJ[\w-]{15,}\.[\w-]{15,}\.[\w-]{10,}|(password|passwd|secret|api_?key|token)\w*["']?\s*[:=]\s*["'`][^"'`\s]{8,}|:\/\/[^\/\s:]+:[^\/\s@]+@/i;
const RULES = [
  ['SQL built from variables', /\b(SELECT\b.+\bFROM|INSERT INTO|UPDATE \w+ SET|DELETE FROM)\b.*(\$\{|["']\s*\+)/i],
  ['Dynamic code execution', /\beval\s*\(|new Function\s*\(/],
  ['Raw HTML injection point', /\.innerHTML\s*\+?=(?!\s*(""|''|``))|dangerouslySetInnerHTML/],
  ['TLS certificate checks disabled', /rejectUnauthorized\s*:\s*false/],
  ['Shell command built from variables', /\bexec(Sync)?\s*\(\s*(`[^`]*\$\{|["'][^"']*["']\s*\+)/]
];
const hide = line => SECRET.test(line) ? '[line with a secret removed]' : line.slice(0, 200);

export function scan(files) {
  const issues = [];
  for (const [path, text] of Object.entries(files)) {
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      if (line.length > 1000) return;
      const base = { path, line: i + 1 };
      if (SECRET.test(line)) return issues.push({ ...base, title: 'Secret written in code', secret: true });
      const rule = RULES.find(r => r[1].test(line));
      if (rule) issues.push({ ...base, title: rule[0], code: lines.slice(Math.max(0, i - 4), i + 5).map(hide).join('\n') });
    });
  }
  // Secrets first; at most 10 issues per run.
  return issues.sort((a, b) => !!b.secret - !!a.secret).slice(0, 10).map((x, id) => ({ id, ...x }));
}
