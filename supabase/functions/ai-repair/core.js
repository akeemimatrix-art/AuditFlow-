// Only adds alt="" text to <img> tags that have none. Nothing else in a file changes.
const IMG = /<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;

export function findMissing(pages) {
  const found = [];
  for (const [path, html] of Object.entries(pages)) {
    for (const m of html.matchAll(IMG)) {
      if (!/^<img/i.test(m[0])) continue;
      const attrs = m[0].replace(/"[^"]*"|'[^']*'/g, '""');
      if (/\salt(\s|=|\/|>)/i.test(attrs) || /\{\{|<%|\$\{/.test(m[0])) continue;
      const context = html.slice(Math.max(0, m.index - 200), m.index + m[0].length + 200).replace(/\s+/g, ' ');
      found.push({ id: found.length, path, index: m.index, tag: m[0], line: html.slice(0, m.index).split('\n').length, context });
    }
  }
  return found;
}

const escape = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function applyAlts(pages, found, alts) {
  const out = { ...pages }, changes = [];
  // Work from the end of each file so earlier positions stay correct.
  for (const f of [...found].reverse()) {
    const text = alts.get(f.id);
    if (typeof text !== 'string') continue;
    const alt = text.replace(/\s+/g, ' ').trim().slice(0, 125);
    const tag = f.tag.replace(/^<img/i, start => start + ' alt="' + escape(alt) + '"');
    out[f.path] = out[f.path].slice(0, f.index) + tag + out[f.path].slice(f.index + f.tag.length);
    changes.unshift({ path: f.path, line: f.line, alt });
  }
  return { pages: out, changes };
}
