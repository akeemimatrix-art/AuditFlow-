import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { classifyDeveloperApiUsage, DEVELOPER_API_DAILY_LIMIT } from './rate-limit.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
};
const send = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, 'Content-Type': 'application/json' }
});
const hash = async (value: string) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceKey) return send({ error: 'Developer API is not configured.' }, 503);
    const db = createClient(supabaseUrl, serviceKey);
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    if (!token.startsWith('af_live_')) return send({ error: 'Provide an AuditFlow Developer API key as a Bearer token.' }, 401);
    const { data: keyRow, error: keyError } = await db.from('developer_api_keys')
      .select('id,user_id,name,key_prefix,revoked_at').eq('key_hash', await hash(token)).maybeSingle();
    if (keyError || !keyRow || keyRow.revoked_at) return send({ error: 'Developer API key is invalid or revoked.' }, 401);

    const [{ data: profile }, { data: passes }] = await Promise.all([
      db.from('profiles').select('plan,plan_until').eq('id', keyRow.user_id).maybeSingle(),
      db.from('developer_api_passes').select('expires_at').eq('user_id', keyRow.user_id)
        .gt('expires_at', new Date().toISOString()).order('expires_at', { ascending: false }).limit(1)
    ]);
    const planExpiry = ['plus','pro'].includes(String(profile?.plan ?? '').toLowerCase()) && profile?.plan_until
      && Date.parse(profile.plan_until) > Date.now() ? Date.parse(profile.plan_until) : 0;
    const passExpiry = passes?.[0]?.expires_at ? Date.parse(passes[0].expires_at) : 0;
    const expires = Math.max(planExpiry, passExpiry);
    if (expires <= Date.now()) return send({ error: 'Developer API access has expired. Renew Plus/Pro or purchase an API access pass.' }, 403);
    const userId = keyRow.user_id;
    const path = new URL(req.url).pathname.replace(/\/+$/, '');
    const method = req.method.toUpperCase();

    const consume = async () => {
      const { data: count, error } = await db.rpc('consume_developer_api_key', { p_key_id: keyRow.id });
      const usage = classifyDeveloperApiUsage(count, Boolean(error));
      if (usage === 'unavailable') return send({ error: 'Developer API key is unavailable.' }, 401);
      if (usage === 'rate_limited') return send({ error: 'Daily limit reached: ' + DEVELOPER_API_DAILY_LIMIT + ' requests per key. Try again tomorrow.' }, 429);
      return null;
    };

    if (method === 'GET' && (path.endsWith('/v1') || path.endsWith('/v1/me') || path.endsWith('/v1/account'))) {
      const limited = await consume();
      if (limited) return limited;
      return send({
        account_id: userId, key_name: keyRow.name, plan: profile?.plan ?? 'free',
        developer_api_access_expires_at: new Date(expires).toISOString(),
        daily_request_limit: DEVELOPER_API_DAILY_LIMIT,
        endpoints: {
          website_audit: 'POST /functions/v1/developer-api/v1/audits',
          codebase_audit: 'POST /functions/v1/developer-api/v1/audits/codebase',
          list_audits: 'GET /functions/v1/developer-api/v1/audits',
          audit_detail: 'GET /functions/v1/developer-api/v1/audits/{job_id}'
        }
      });
    }

    if (method === 'GET' && path.endsWith('/v1/audits')) {
      const limited = await consume();
      if (limited) return limited;
      const limit = Math.min(50, Math.max(1, Number(new URL(req.url).searchParams.get('limit') ?? 20) || 20));
      const { data, error } = await db.from('audit_jobs')
        .select('id,url,status,unlocked,preview,created_at,status_at')
        .eq('user_id', userId).order('created_at', { ascending: false }).limit(limit);
      if (error) return send({ error: 'Could not load audit history.' }, 500);
      return send({ audits: data ?? [], count: data?.length ?? 0 });
    }

    const detailMatch = path.match(/\/v1\/audits\/([0-9a-f-]{36})$/i);
    if (method === 'GET' && detailMatch) {
      const limited = await consume();
      if (limited) return limited;
      const { data: job, error } = await db.from('audit_jobs')
        .select('id,url,status,unlocked,preview,created_at,status_at')
        .eq('id', detailMatch[1]).eq('user_id', userId).maybeSingle();
      if (error || !job) return send({ error: 'Audit not found.' }, 404);
      let report = null;
      if (job.unlocked) {
        const { data } = await db.from('audit_reports').select('report').eq('job_id', job.id).maybeSingle();
        report = data?.report ?? null;
      }
      return send({ audit: job, report });
    }

    if (method === 'POST' && path.endsWith('/v1/audits')) {
      // The downstream run-audit function meters Developer API keys once.
      const body = await req.json().catch(() => null);
      if (!body || typeof body.url !== 'string') return send({ error: 'Send JSON with a public website url.' }, 400);
      const response = await fetch(supabaseUrl + '/functions/v1/run-audit', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, apikey: serviceKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: body.url })
      });
      const payload = await response.json().catch(() => ({ error: 'Audit service returned an invalid response.' }));
      return send(payload, response.status);
    }

    if (method === 'POST' && path.endsWith('/v1/audits/codebase')) {
      // The downstream audit-code function meters Developer API keys once.
      const incoming = await req.formData().catch(() => null);
      const file = incoming?.get('file');
      if (!(file instanceof File)) return send({ error: 'Send multipart/form-data with a single file field named file.' }, 400);
      const outgoing = new FormData();
      outgoing.append('file', file, file.name);
      const response = await fetch(supabaseUrl + '/functions/v1/audit-code', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, apikey: serviceKey },
        body: outgoing
      });
      const payload = await response.json().catch(() => ({ error: 'Codebase audit service returned an invalid response.' }));
      return send(payload, response.status);
    }

    return send({ error: 'Endpoint not found. Use GET /v1/me, GET /v1/audits, GET /v1/audits/{id}, POST /v1/audits or POST /v1/audits/codebase.' }, 404);
  } catch (error) {
    console.error('developer-api failed:', error);
    return send({ error: 'Developer API request could not be processed.' }, 500);
  }
});