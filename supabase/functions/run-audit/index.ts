import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

// Auth is checked inside the function with getUser().
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const send = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return send({ error: 'Use POST.' }, 405);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const token = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return send({ error: 'Sign in first, under Settings.' }, 401);

  let url: URL;
  try { url = new URL((await req.json()).url); } catch { return send({ error: 'Enter a full web address.' }, 400); }
  const host = url.hostname;
  if (!['http:', 'https:'].includes(url.protocol) || url.username || !host.includes('.') || /^[\d.]+$/.test(host) || host.startsWith('[') || /\.(local|internal|localhost)$/.test(host) || url.href.length > 500)
    return send({ error: 'Enter a public website address.' }, 400);
  const key = Deno.env.get('PAGESPEED_API_KEY');
  if (!key) return send({ error: 'The audit service is not set up yet.' }, 503);

  const since = new Date(Date.now() - 86400000).toISOString();
  const { data: cached } = await db.from('audit_jobs').select('id, preview').eq('user_id', user.id).eq('url', url.href).eq('status', 'preview_ready').gte('created_at', since).limit(1);
  if (cached?.[0]) return send({ ...cached[0].preview, job_id: cached[0].id });

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown';
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip + Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')));
  const ipHash = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');

  // Insert first, then count, so parallel requests cannot slip past the cap.
  const { data: job, error } = await db.from('audit_jobs').insert({ user_id: user.id, url: url.href, status: 'running', ip_hash: ipHash }).select('id').single();
  if (error) return send({ error: 'Could not start the audit.' }, 500);
  const count = async (col: string, val: string) => (await db.from('audit_jobs').select('id', { count: 'exact', head: true }).eq(col, val).neq('status', 'failed').gte('created_at', since)).count ?? 0;
  const fail = async (message: string, status: number) => { await db.from('audit_jobs').update({ status: 'failed' }).eq('id', job.id); return send({ error: message }, status); };
  if (await count('user_id', user.id) > 3) return fail('You have used your 3 free previews for today.', 429);
  if (await count('ip_hash', ipHash) > 15) return fail('Too many previews from this network today.', 429);

  try {
    const api = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
    api.searchParams.set('url', url.href);
    api.searchParams.set('key', key);
    api.searchParams.set('strategy', 'mobile');
    for (const c of ['performance', 'seo', 'accessibility', 'best-practices']) api.searchParams.append('category', c);
    const res = await fetch(api, { signal: AbortSignal.timeout(100000) });
    if (!res.ok) return fail('Could not analyse that site. Check the address and try again.', 502);
    const lh = (await res.json()).lighthouseResult;
    const scores: Record<string, number> = {};
    for (const c of Object.values<any>(lh.categories)) scores[c.title] = Math.round((c.score ?? 0) * 100);
    const findings = Object.values<any>(lh.audits)
      .filter((a) => a.score !== null && a.score < 0.9 && ['binary', 'numeric', 'metricSavings'].includes(a.scoreDisplayMode))
      .sort((a, b) => a.score - b.score)
      .map((a) => ({ title: a.title, value: a.displayValue ?? '', description: a.description, details: a.details ?? null }));
    const values = Object.values(scores);
    const preview = {
      url: url.href,
      overall: Math.round(values.reduce((s, n) => s + n, 0) / values.length),
      scores,
      total: findings.length,
      top: findings.slice(0, 3).map((f) => ({ title: f.title, value: f.value }))
    };
    const raw = await db.from('audit_raw').insert({ job_id: job.id, findings });
    if (raw.error) return fail('Could not save the audit.', 500);
    await db.from('audit_jobs').update({ status: 'preview_ready', preview }).eq('id', job.id);
    return send({ ...preview, job_id: job.id });
  } catch {
    return fail('The audit took too long or failed. Please try again.', 502);
  }
});
