import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'npm:fflate@0.8.2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage', 'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS' };
const send = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const base = `body{font-family:var(--font);background:var(--bg);color:var(--ink);line-height:1.55}\nh1,h2,h3{line-height:1.2;text-align:left}\na{color:var(--accent)}\nbutton,input,select,textarea{font:inherit;border-radius:var(--radius)}\nbutton,input[type=submit]{background:var(--accent);color:var(--on);border:0;padding:.7em 1.1em}\nbutton:active{opacity:.7;transform:scale(.98)}\ninput:not([type=submit]):not([type=checkbox]):not([type=radio]),select,textarea{background:var(--card);color:var(--ink);border:1px solid var(--line);padding:.65em}\n.card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:16px}\nimg{max-width:100%;height:auto}\n`;
const looks: Record<string, string> = {
  ember: ':root{--bg:#f6efff;--card:#fff;--ink:#2b124b;--line:#e8d7f7;--accent:#ee5b3c;--on:#fff;--radius:18px;--font:system-ui,sans-serif}',
  light: ':root{--bg:#f8f9fa;--card:#fff;--ink:#111827;--line:#e5e7eb;--accent:#6d28d9;--on:#fff;--radius:10px;--font:system-ui,sans-serif}',
  dark: ':root{--bg:#0b0e14;--card:#151a23;--ink:#f3f4f6;--line:#2a3140;--accent:#34d399;--on:#06281c;--radius:12px;--font:system-ui,sans-serif}',
  apple: ':root{--bg:#f2f2f7;--card:#fff;--ink:#1c1c1e;--line:#e5e5ea;--accent:#0066cc;--on:#fff;--radius:14px;--font:-apple-system,BlinkMacSystemFont,"Helvetica Neue",sans-serif}'
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return send({ error: 'Use POST.' }, 405);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: { user } } = await db.auth.getUser(req.headers.get('Authorization')?.replace('Bearer ', '') ?? '');
  if (!user) return send({ error: 'Log in first.' }, 401);
  const { data: planProfile } = await db.from('profiles')
    .select('plan, plan_until, credits').eq('id', user.id).maybeSingle();
  const candidatePlan = String(planProfile?.plan ?? 'free').toLowerCase();
  const expiry = planProfile?.plan_until ? Date.parse(planProfile.plan_until) : null;
  const planIsActive = !planProfile?.plan_until || (Number.isFinite(expiry) && expiry > Date.now());
  const plan = planIsActive && (candidatePlan === 'plus' || candidatePlan === 'pro') ? candidatePlan : 'free';
  const maxMb = plan === 'pro' ? 50 : plan === 'plus' ? 15 : 2;
  const tooBig = () => send({ error: 'Your ' + plan.toUpperCase() + ' plan allows uploads up to ' + maxMb + ' MB.' }, 413);
  if (Number(req.headers.get('content-length') ?? 0) > (maxMb + 1) * 1024 * 1024) return tooBig();
  const form = await req.formData().catch(() => null);
  const file = form?.get('file'), look = String(form?.get('look'));
  if (!(file instanceof File)) return send({ error: 'Upload a project ZIP.' }, 400);
  if (!/\.zip$/i.test(file.name)) return send({ error: 'Fix & Restyle accepts ZIP archives only.' }, 400);
  if (file.size === 0) return send({ error: 'The selected ZIP is empty.' }, 400);
  if (file.size > maxMb * 1024 * 1024) return tooBig();
  if (!Object.hasOwn(looks, look)) return send({ error: 'Choose a look.' }, 400);
  const profile = planProfile;

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return send({ error: "That file is not a valid ZIP archive." }, 400);
    const ref = 'repair:' + user.id + ':' + look + ':' + Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
    const { data: done } = await db.from('credit_ledger').select('id').eq('payment_ref', ref).maybeSingle();
    if (!done && !(profile?.credits > 0)) return send({ error: 'You need 1 credit to download a fixed ZIP.' }, 402);

    let total = 0, count = 0, unsafe = false;
    const left: string[] = [];
    const files = unzipSync(bytes, { filter: (f) => {
      if (f.name.endsWith('/')) return false;
      if (f.name.startsWith('/') || f.name.includes('\\') || f.name.split('/').includes('..')) { unsafe = true; return false; }
      if (/(^|\/)(node_modules|\.git)\/|(^|\/)\.env|\.(pem|key)$/.test(f.name)) { left.push(f.name); return false; }
      total += f.originalSize; count++;
      if (total > 40_000_000 || count > 2000) { unsafe = true; return false; }
      return true;
    } });
    if (unsafe) return send({ error: 'That ZIP is too large when opened or has unsafe file paths.' }, 400);
    const pages = Object.keys(files).filter((p) => /\.html?$/i.test(p) && !p.startsWith('__MACOSX'));
    if (!pages.length) return send({ error: 'No HTML pages found. Version 1 restyles plain HTML and CSS sites only. You were not charged.' }, 400);

    // The theme sits next to the shallowest page; every page links to it relatively.
    const home = pages.slice().sort((a, b) => a.split('/').length - b.split('/').length)[0];
    const root = home.slice(0, home.lastIndexOf('/') + 1);
    const theme = root + 'auditflow-theme.css';
    if (files[theme]) return send({ error: 'This project already has auditflow-theme.css. Upload your original ZIP.' }, 400);
    files[theme] = strToU8(looks[look] + '\n' + base);
    const log = ['# AuditFlow change log', '', `Look: ${look}`, `Added: ${theme}`, ''];
    for (const page of pages) {
      let html: string;
      try { html = new TextDecoder('utf-8', { fatal: true }).decode(files[page]); } catch { log.push(`- ${page}: skipped (not UTF-8)`); continue; }
      if (!/<\/head>/i.test(html) || !page.startsWith(root)) { log.push(`- ${page}: skipped (no </head>, or outside the main folder)`); continue; }
      const depth = page.slice(root.length).split('/').length - 1;
      let extra = `<link rel="stylesheet" href="${'../'.repeat(depth)}auditflow-theme.css">\n`;
      const changes = ['linked the theme'];
      if (!/name=["']viewport/i.test(html)) { extra = '<meta name="viewport" content="width=device-width, initial-scale=1">\n' + extra; changes.push('added the missing mobile viewport tag'); }
      files[page] = strToU8(html.replace(/<\/head>/i, () => extra + '</head>'));
      log.push(`- ${page}: ${changes.join('; ')}. Check: tags inserted before </head>; not viewed in a browser.`);
    }
    log.push('', '## Check yourself', 'Open each page: your own CSS may override parts of the look, or the look may change something you wanted kept.', 'No JavaScript was changed or run.');
    if (left.length) log.push('', '## Left out of this ZIP for safety', ...left.slice(0, 50).map((p) => '- ' + p));
    files[root + 'AUDIT_CHANGELOG.md'] = strToU8(log.join('\n'));
    const output = zipSync(files);

    // Charge only after the ZIP has been built.
    const paid = await db.rpc('charge_repair', { p_user: user.id, p_ref: ref });
    if (paid.error || !paid.data) return send({ error: 'You need 1 credit to download a fixed ZIP.' }, 402);
    return new Response(output, { headers: { ...cors, 'Content-Type': 'application/octet-stream' } });
  } catch (e) {
    console.error(e);
    return send({ error: 'Could not repair that ZIP. You were not charged.' }, 400);
  }
});
