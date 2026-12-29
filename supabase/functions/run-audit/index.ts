import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { classifyDeveloperApiUsage, DEVELOPER_API_DAILY_LIMIT } from '../developer-api/rate-limit.ts';
import { classifyPageSpeedFailure, classifyPageSpeedTransportFailure, safeFailureDiagnostics } from './diagnostics.ts';
import { buildAuditPreview, reuseCachedAuditPreview } from '../_shared/audit-lifecycle.ts';
import { readTextBodyLimited, validatePublicHttpUrl } from './url-security.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS'
};
const send = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, 'Content-Type': 'application/json' }
});
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return send({ error: 'Use POST.' }, 405);

  let db: any = null;
  let jobId: string | null = null;
  let apiKey = '';
  let stage = 'initialization';

  const fail = async (message: string, status = 500, failureCode?: string) => {
    const diagnostic = safeFailureDiagnostics(stage, message, apiKey);
    const code = String(failureCode || diagnostic.code).slice(0, 80);
    if (db && jobId) {
      try {
        const { error } = await db.from('audit_jobs')
          .update({
            status: 'failed',
            status_at: new Date().toISOString(),
            failure_stage: diagnostic.stage,
            failure_code: code,
            failure_message: diagnostic.message
          })
          .eq('id', jobId);
        if (error) console.error('Could not persist website audit diagnostics:', error.message);
      } catch (updateError) {
        console.error('Could not persist website audit diagnostics:', String(updateError));
      }
    }
    return send({ error: diagnostic.message, code }, status);
  };

  try {
    stage = 'configuration';
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceKey) {
      console.error('run-audit is missing Supabase server configuration.');
      return send({ error: 'The audit service is not configured. Please contact support.' }, 503);
    }
    db = createClient(supabaseUrl, serviceKey);

    stage = 'authentication';
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    if (!token) return send({ error: 'Sign in or provide an active AuditFlow developer API key.' }, 401);
    let user: any = null;
    if (token.startsWith('af_live_')) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
      const keyHash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
      const { data: keyRow } = await db.from('developer_api_keys')
        .select('id,user_id,revoked_at').eq('key_hash', keyHash).maybeSingle();
      if (!keyRow || keyRow.revoked_at) return send({ error: 'Developer API key is invalid or revoked.' }, 401);
      const [{ data: profile }, { data: passes }] = await Promise.all([
        db.from('profiles').select('plan,plan_until').eq('id', keyRow.user_id).maybeSingle(),
        db.from('developer_api_passes').select('expires_at').eq('user_id', keyRow.user_id).gt('expires_at', new Date().toISOString()).order('expires_at', { ascending: false }).limit(1)
      ]);
      const planExpiry = ['plus','pro'].includes(String(profile?.plan ?? '').toLowerCase()) && profile?.plan_until && Date.parse(profile.plan_until) > Date.now()
        ? Date.parse(profile.plan_until) : 0;
      const passExpiry = passes?.[0]?.expires_at ? Date.parse(passes[0].expires_at) : 0;
      if (Math.max(planExpiry, passExpiry) <= Date.now()) return send({ error: 'Developer API access has expired. Renew Plus/Pro or purchase an API access pass.' }, 403);
      const { data: requestCount, error: usageError } = await db.rpc('consume_developer_api_key', { p_key_id: keyRow.id });
      const usageDecision = classifyDeveloperApiUsage(requestCount, Boolean(usageError));
      if (usageDecision === 'unavailable') return send({ error: 'Developer API key is unavailable.' }, 401);
      if (usageDecision === 'rate_limited') return send({ error: 'Daily API request limit reached (' + DEVELOPER_API_DAILY_LIMIT + ' requests per key). Try again tomorrow.' }, 429);
      user = { id: keyRow.user_id };
    } else {
      const { data: authData, error: authError } = await db.auth.getUser(token);
      if (authError || !authData?.user) return send({ error: 'Your sign-in has expired. Log in and try again.' }, 401);
      user = authData.user;
    }

    stage = 'input validation';
    const body = await req.json().catch(() => null);
    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';
    if (!rawUrl) return send({ error: 'Enter a full website address.' }, 400);
    let url: URL;
    try { url = new URL(rawUrl); } catch { return send({ error: 'Enter a full website address, including https://.' }, 400); }
    if (url.href.length > 500) return send({ error: 'Enter a public website address.' }, 400);

    stage = 'URL security validation';
    const urlSafety = await validatePublicHttpUrl(url.href);
    if (!urlSafety.ok) return send({ error: urlSafety.message, code: urlSafety.code }, 400);

    stage = 'PageSpeed configuration';
    apiKey = (Deno.env.get('PAGESPEED_API_KEY') ?? '').trim().replace(/^["']|["']$/g, '');
    if (!apiKey) return send({ error: 'The PageSpeed audit service is not configured yet. Please contact support.' }, 503);

    stage = 'cache lookup';
    const since = new Date(Date.now() - 86400000).toISOString();
    const { data: cached, error: cacheError } = await db.from('audit_jobs')
      .select('id,user_id,preview,status,unlocked')
      .eq('user_id', user.id)
      .eq('url', url.href)
      .in('status', ['preview_ready', 'complete'])
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(1);
    if (cacheError) throw cacheError;
    const reusable = reuseCachedAuditPreview(cached?.[0], user.id);
    if (reusable) return send(reusable);

    stage = 'request tracking';
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown';
    const ipHashBytes = await crypto.subtle.digest(
      'SHA-256', new TextEncoder().encode(ip + serviceKey)
    );
    const ipHash = Array.from(new Uint8Array(ipHashBytes), b => b.toString(16).padStart(2, '0')).join('');

    stage = 'create audit job';
    const { data: job, error: insertError } = await db.from('audit_jobs')
      .insert({ user_id: user.id, url: url.href, status: 'running', ip_hash: ipHash })
      .select('id').single();
    if (insertError || !job?.id) {
      console.error('run-audit job insert failed:', insertError?.message ?? 'No job ID returned');
      return send({ error: 'Could not start the audit. Please retry.', code: 'AUDIT_JOB_INSERT_FAILED' }, 500);
    }
    jobId = job.id;

    stage = 'daily preview limits';
    const count = async (column: string, value: string) => {
      const result = await db.from('audit_jobs').select('id', { count: 'exact', head: true })
        .eq(column, value).neq('status', 'failed').gte('created_at', since);
      if (result.error) throw result.error;
      return result.count ?? 0;
    };
    if (await count('user_id', user.id) > 3) return await fail('You have used your 3 free previews for today.', 429, 'USER_DAILY_PREVIEW_LIMIT');
    if (await count('ip_hash', ipHash) > 15) return await fail('Too many previews from this network today.', 429, 'NETWORK_DAILY_PREVIEW_LIMIT');

    stage = 'PageSpeed request';
    const api = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
    api.searchParams.set('url', url.href);
    api.searchParams.set('key', apiKey);
    api.searchParams.set('strategy', 'mobile');
    for (const category of ['performance', 'seo', 'accessibility', 'best-practices']) {
      api.searchParams.append('category', category);
    }

    let response: Response | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      response = await fetch(api, { signal: AbortSignal.timeout(65000) });
      if (response.ok || ![429, 500, 502, 503, 504].includes(response.status) || attempt === 1) break;
      console.warn('PageSpeed returned a temporary error; retrying once:', response.status);
      await sleep(900);
    }
    if (!response) throw new Error('PageSpeed did not return a response.');
    let responseText = '';
    try {
      responseText = await readTextBodyLimited(response, 5_000_000);
    } catch (bodyError) {
      console.error('PageSpeed response exceeded the safe read limit or was invalid UTF-8.');
      return await fail('Google PageSpeed returned a response that was too large or could not be read safely.', 502, 'PAGESPEED_RESPONSE_TOO_LARGE');
    }
    if (!response.ok) {
      const classified = classifyPageSpeedFailure(response.status, responseText);
      console.error('PageSpeed API rejected website audit:', JSON.stringify({
        status: response.status,
        code: classified.code,
        message: classified.message
      }));
      return await fail(classified.message + ' (code ' + response.status + ')', 502, classified.code);
    }

    stage = 'parse PageSpeed response';
    const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
    if (!contentType.includes('application/json') && !contentType.includes('+json')) {
      return await fail('Google PageSpeed returned an unexpected response type. Please retry.', 502, 'PAGESPEED_CONTENT_TYPE_INVALID');
    }
    const payload = JSON.parse(responseText);
    const lighthouse = payload?.lighthouseResult;
    if (!lighthouse?.categories || !lighthouse?.audits) {
      console.error('PageSpeed returned no Lighthouse result.');
      return await fail('The PageSpeed service returned an incomplete audit. Please retry.', 502, 'PAGESPEED_INCOMPLETE_RESPONSE');
    }

    stage = 'validate PageSpeed final URL';
    const finalUrlValue = typeof lighthouse.finalUrl === 'string' && lighthouse.finalUrl
      ? lighthouse.finalUrl
      : url.href;
    const finalUrlSafety = await validatePublicHttpUrl(finalUrlValue);
    if (!finalUrlSafety.ok) {
      return await fail('PageSpeed followed a redirect to a URL that is not publicly reachable. The report was not created.', 502, 'PAGESPEED_REDIRECT_TARGET_REJECTED');
    }

    stage = 'build audit preview';
    const scores: Record<string, number> = {};
    for (const category of Object.values<any>(lighthouse.categories)) {
      scores[category.title] = Math.round((category.score ?? 0) * 100);
    }
    const findings = Object.values<any>(lighthouse.audits)
      .filter(a => a.score !== null && a.score < 0.9 &&
        ['binary', 'numeric', 'metricSavings'].includes(a.scoreDisplayMode))
      .sort((a, b) => a.score - b.score)
      .map(a => ({
        title: a.title,
        value: a.displayValue ?? '',
        description: a.description,
        details: a.details ?? null
      }));
    const values = Object.values(scores);
    if (!values.length) return await fail('The website audit did not return category scores. Please retry.', 502, 'PAGESPEED_NO_CATEGORY_SCORES');
    const preview = buildAuditPreview(url.href, scores, findings, finalUrlSafety.url);

    stage = 'save findings';
    const rawResult = await db.from('audit_raw').insert({ job_id: jobId, findings });
    if (rawResult.error) throw rawResult.error;

    stage = 'save audit preview';
    const updateResult = await db.from('audit_jobs')
      .update({ status: 'preview_ready', preview, status_at: new Date().toISOString(), failure_stage: null, failure_code: null, failure_message: null })
      .eq('id', jobId);
    if (updateResult.error) throw updateResult.error;

    return send({ ...preview, job_id: jobId });
  } catch (error) {
    const diagnostic = stage === 'PageSpeed request'
      ? classifyPageSpeedTransportFailure(error)
      : null;
    const safe = safeFailureDiagnostics(stage, String(error instanceof Error ? error.message : error), apiKey);
    console.error('run-audit failed:', JSON.stringify({
      jobId,
      stage: safe.stage,
      code: diagnostic?.code || safe.code,
      message: safe.message
    }));
    return await fail(
      diagnostic?.message || ('The website audit failed during ' + stage + '. No credit was charged. Please try again.'),
      502,
      diagnostic?.code || 'AUDIT_INTERNAL_ERROR'
    );
  }
});
