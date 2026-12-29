import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { classifyDeveloperApiUsage, DEVELOPER_API_DAILY_LIMIT } from '../developer-api/rate-limit.ts';

import { buildCodebaseCacheKey, interpretCodebaseClaim } from './codebase-cache.ts';
import { classifySensitiveZipPath, isSupportedAuditPath } from './zip-safety.ts';
import { getActivePaidPlan } from '../_shared/repair-entitlements.ts';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage', 'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS' };
const send = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const hex = async (data: BufferSource) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (b) => b.toString(16).padStart(2, '0')).join('');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return send({ error: 'Use POST.' }, 405);
  try {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!token) return send({ error: 'Log in or provide an active AuditFlow developer API key.' }, 401);
  let user: any = null;
  if (token.startsWith('af_live_')) {
    const keyHash = await hex(new TextEncoder().encode(token));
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
    if (authError || !authData?.user) return send({ error: 'Log in first.' }, 401);
    user = authData.user;
  }
  const { data: profile } = await db.from('profiles')
    .select('plan, plan_until').eq('id', user.id).maybeSingle();
  const plan = getActivePaidPlan(profile?.plan, profile?.plan_until);
  const maxMb = plan === 'pro' ? 50 : plan === 'plus' ? 15 : 2;
  const tooBig = () => send({ error: 'Your ' + plan.toUpperCase() + ' plan allows uploads up to ' + maxMb + ' MB.' }, 413);
  if (Number(req.headers.get('content-length') ?? 0) > (maxMb + 1) * 1024 * 1024) return tooBig();

  const file = (await req.formData().catch(() => null))?.get('file');
  if (!(file instanceof File)) return send({ error: 'Choose a ZIP or one source file.' }, 400);
  if (file.size === 0) return send({ error: 'The selected file is empty.' }, 400);
  if (file.size > maxMb * 1024 * 1024) return tooBig();

  const bytes = new Uint8Array(await file.arrayBuffer());
  const isZip = /\.zip$/i.test(file.name);
  const safeName = (file.name.split(/[\\/]/).pop() ?? 'upload')
    .replace(/[^a-zA-Z0-9._+-]/g, '_').slice(0, 100);
  if (isZip) {
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return send({ error: 'That file is not a valid ZIP archive.' }, 400);
  } else {
    if (classifySensitiveZipPath(safeName)) return send({ error: 'That source file appears to contain credentials or a private key. Remove it before uploading.' }, 400);
    if (!isSupportedAuditPath(safeName)) {
      return send({ error: 'Choose one supported source file, such as JS, TS, Python, HTML, CSS, JSON or requirements.txt.' }, 400);
    }
  }
  const fileHash = await hex(bytes);
  const name = buildCodebaseCacheKey(isZip, safeName, fileHash);

  const since = new Date(Date.now() - 86400000).toISOString();
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown';
  const ipHash = await hex(new TextEncoder().encode(ip + Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')));
  const { data: claimRows, error: claimError } = await db.rpc('claim_codebase_audit', {
    p_user: user.id,
    p_url: name,
    p_ip_hash: ipHash
  });
  if (claimError) {
    console.error('Atomic codebase scan claim failed:', claimError.message);
    return send({ error: 'Could not claim or reuse this project scan. Please retry.' }, 500);
  }

  const claim = Array.isArray(claimRows) ? claimRows[0] : claimRows;
  const claimState = interpretCodebaseClaim(claim);
  if (!claim || !claimState) {
    console.error('Atomic codebase scan claim returned an invalid state.');
    return send({ error: 'The scan service returned an invalid job claim. Please retry.' }, 500);
  }

  if (claimState.action === 'in_progress') {
    return send({
      status: 'running',
      job_id: claimState.jobId,
      cached: true,
      message: 'An identical project scan is already running. Retry shortly to reuse its saved preview.'
    }, 202);
  }

  if (claimState.action === 'reuse_preview') {
    return send({
      ...((claimState.preview && typeof claimState.preview === 'object') ? claimState.preview as Record<string, unknown> : {}),
      job_id: claimState.jobId,
      unlocked: claimState.unlocked,
      cached: true
    });
  }

  const job = { id: claimState.jobId };
  const count = async (col: string, val: string) =>
    (await db.from('audit_jobs').select('id',{count:'exact',head:true})
      .eq(col,val).neq('status','failed').gte('created_at',since)).count ?? 0;

  const failJob = async (message:string,status:number,code:string) => {
    await db.from('audit_jobs').update({
      status:'failed',
      status_at:new Date().toISOString(),
      failure_stage:'Codebase upload queue',
      failure_code:code,
      failure_message:message.slice(0,500)
    }).eq('id',job.id);
    return send({error:message,code},status);
  };

  try {
    if(await count('user_id',user.id)>3) {
      return await failJob('You have used your 3 free previews for today.',429,'USER_DAILY_PREVIEW_LIMIT');
    }
    if(await count('ip_hash',ipHash)>15) {
      return await failJob('Too many previews from this network today.',429,'NETWORK_DAILY_PREVIEW_LIMIT');
    }

    const objectPath=user.id+'/'+job.id+'/'+safeName;
    const {error:queueInsertError}=await db.from('codebase_scan_queue').insert({
      job_id:job.id,
      user_id:user.id,
      cache_key:name,
      original_name:safeName,
      is_zip:isZip,
      object_path:objectPath,
      status:'uploading'
    });
    if(queueInsertError) {
      console.error('Could not create durable codebase queue record:',queueInsertError.message);
      return await failJob('Could not queue the project scan. Please retry.',503,'CODEBASE_QUEUE_INSERT_FAILED');
    }

    const {error:uploadError}=await db.storage.from('codebase-inputs').upload(objectPath,bytes,{
      contentType:isZip?'application/zip':'application/octet-stream',
      cacheControl:'1800',
      upsert:false
    });
    if(uploadError) {
      await db.from('codebase_scan_queue').update({
        status:'failed',
        last_error:'The private source upload could not be stored.',
        processed_at:new Date().toISOString(),
        updated_at:new Date().toISOString()
      }).eq('job_id',job.id);
      console.error('Could not store codebase input:',uploadError.message);
      return await failJob('Could not store the project upload securely. Please retry.',503,'CODEBASE_INPUT_STORAGE_FAILED');
    }

    const {error:queueUpdateError}=await db.from('codebase_scan_queue').update({
      status:'queued',
      available_at:new Date().toISOString(),
      updated_at:new Date().toISOString()
    }).eq('job_id',job.id).eq('status','uploading');

    if(queueUpdateError) {
      await db.storage.from('codebase-inputs').remove([objectPath]);
      await db.from('codebase_scan_queue').update({
        status:'failed',
        last_error:'The stored upload could not be moved into the queue.',
        processed_at:new Date().toISOString(),
        updated_at:new Date().toISOString()
      }).eq('job_id',job.id);
      console.error('Could not activate codebase queue record:',queueUpdateError.message);
      return await failJob('Could not start the background project scan. Please retry.',503,'CODEBASE_QUEUE_ACTIVATION_FAILED');
    }

    await db.from('audit_jobs').update({status_at:new Date().toISOString()}).eq('id',job.id);
    return send({
      status:'queued',
      job_id:job.id,
      queued:true,
      cached:false,
      message:'The project was uploaded securely and queued for background scanning.'
    },202);
  } catch(error) {
    console.error('Could not queue codebase scan:',error instanceof Error?error.message:'unknown error');
    await db.from('codebase_scan_queue').update({
      status:'failed',
      last_error:'The queue request failed before processing began.',
      processed_at:new Date().toISOString(),
      updated_at:new Date().toISOString()
    }).eq('job_id',job.id).eq('status','uploading');
    await db.from('audit_jobs').update({
      status:'failed',
      status_at:new Date().toISOString(),
      failure_stage:'Codebase upload queue',
      failure_code:'CODEBASE_QUEUE_FAILED',
      failure_message:'The project could not be queued. Please retry.'
    }).eq('id',job.id);
    return send({error:'The project could not be queued. Please retry.'},500);
  }
  } catch (error) {
    console.error('audit-code request setup failed:', error);
    return send({ error: 'The codebase scan could not start. Check your sign-in and connection, then retry.' }, 500);
  }
});
