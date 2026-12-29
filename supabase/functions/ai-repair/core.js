// Every fix only INSERTS text. Existing code is never removed or rewritten.
const TAG = `(?:[^>"']|"[^"]*"|'[^']*')*`;
const bare = tag => tag.replace(/"[^"]*"|'[^']*'/g, '""');
const has = (tag, name) => new RegExp('\\s' + name + '(\\s|=|/|>)', 'i').test(bare(tag));
const value = (tag, name) => tag.match(new RegExp('\\s' + name + '\\s*=\\s*["\']?([^"\'\\s>]*)', 'i'))?.[1] ?? '';

export function findGaps(pages) {
  const gaps = [];
  for (const [path, html] of Object.entries(pages)) {
    // Blank out comments, scripts and styles without moving any positions.
    const text = html.replace(/<!--[\s\S]*?-->|<(script|style|template)\b[\s\S]*?<\/\1>/gi, m => m.replace(/[^\n]/g, ' '));
    const add = (kind, at, index, tag) => gaps.push({ id: gaps.length, kind, path, at, tag, line: html.slice(0, index).split('\n').length, context: text.slice(Math.max(0, index - 250), index + tag.length + 250).replace(/\s+/g, ' ') });
    const root = text.match(new RegExp('<html\\b' + TAG + '>', 'i'));
    if (root && !has(root[0], 'lang')) add('lang', root.index + 5, root.index, root[0]);
    const head = text.search(/<\/head>/i);
    if (head >= 0 && !/<title[\s>]/i.test(text)) add('title', head, head, '</head>');
    const labels = [...text.matchAll(/<label\b[\s\S]*?<\/label>/gi)].map(m => [m.index, m.index + m[0].length]);
    for (const m of text.matchAll(new RegExp('<(img|input|select|textarea)\\b' + TAG + '>', 'gi'))) {
      const tag = m[0], name = m[1].toLowerCase(), at = m.index + 1 + name.length;
      if (/\{\{|<%|\$\{|\{\.\.\./.test(tag)) continue;
      if (name === 'img') { if (!has(tag, 'alt')) add('alt', at, m.index, tag); continue; }
      if (/^(hidden|submit|button|reset|image)$/i.test(value(tag, 'type'))) continue;
      if (has(tag, 'aria-label') || has(tag, 'aria-labelledby') || has(tag, 'title')) continue;
      if (labels.some(([a, b]) => m.index > a && m.index < b)) continue;
      const id = value(tag, 'id');
      if (id && [...text.matchAll(/<label\b[^>]*>/gi)].some(l => value(l[0], 'for') === id)) continue;
      add('label', at, m.index, tag);
    }
  }
  return gaps;
}

const escape = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function applyFixes(pages, gaps, answers) {
  const out = { ...pages }, changes = [];
  // Insert from the end of each file so earlier positions stay correct.
  for (const g of [...gaps].sort((a, b) => b.at - a.at)) {
    if (typeof answers.get(g.id) !== 'string') continue;
    const text = answers.get(g.id).replace(/\s+/g, ' ').trim().slice(0, g.kind === 'title' ? 70 : 125);
    if (!text && g.kind !== 'alt') continue;
    if (g.kind === 'lang' && !/^[a-z]{2,3}(-[A-Z]{2})?$/.test(text)) continue;
    const add = g.kind === 'title' ? '<title>' + escape(text) + '</title>\n'
      : ' ' + (g.kind === 'label' ? 'aria-label' : g.kind) + '="' + escape(text) + '"';
    out[g.path] = out[g.path].slice(0, g.at) + add + out[g.path].slice(g.at);
    changes.push({ kind: g.kind, path: g.path, line: g.line, text });
  }
  changes.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line);
  return { pages: out, changes };
}
