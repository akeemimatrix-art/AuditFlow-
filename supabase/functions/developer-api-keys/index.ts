import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const send = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, 'Content-Type': 'application/json' }
});
const hash = async (value: string) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
};
const accessUntil = async (db: any, userId: string) => {
  const [{ data: profile, error: profileError }, { data: passes, error: passError }] = await Promise.all([
    db.from('profiles').select('plan,plan_until').eq('id', userId).maybeSingle(),
    db.from('developer_api_passes').select('expires_at').eq('user_id', userId)
      .gt('expires_at', new Date().toISOString()).order('expires_at', { ascending: false }).limit(1)
  ]);
  if (profileError || passError) throw new Error('Could not verify Developer API access.');
  const planExpiry = ['plus','pro'].includes(String(profile?.plan ?? '').toLowerCase()) && profile?.plan_until
    && Date.parse(profile.plan_until) > Date.now() ? Date.parse(profile.plan_until) : 0;
  const passExpiry = passes?.[0]?.expires_at ? Date.parse(passes[0].expires_at) : 0;
  const expiry = Math.max(planExpiry, passExpiry);
  return expiry > Date.now() ? new Date(expiry).toISOString() : null;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return send({ error: 'Use POST.' }, 405);
  try {
    const url = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !serviceKey) return send({ error: 'Developer API key service is not configured.' }, 503);
    const db = createClient(url, serviceKey);
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    const { data: authData, error: authError } = await db.auth.getUser(token);
    if (authError || !authData?.user) return send({ error: 'Sign in to manage Developer API keys.' }, 401);
    const user = authData.user;
    const body: any = await req.json().catch(() => ({}));
    const action = String(body.action ?? 'list');

    if (action === 'list') {
      const { data, error } = await db.from('developer_api_keys')
        .select('id,name,key_prefix,created_at,last_used_at,revoked_at,requests_today,usage_date')
        .eq('user_id', user.id).order('created_at', { ascending: false });
      if (error) return send({ error: 'Could not load your API keys.' }, 500);
      let expiresAt: string | null = null;
      try { expiresAt = await accessUntil(db, user.id); }
      catch (error) { return send({ error: (error as Error).message }, 503); }
      return send({ keys: data ?? [], access_active: Boolean(expiresAt), access_expires_at: expiresAt });
    }

    if (action === 'create') {
      const expiresAt = await accessUntil(db, user.id);
      if (!expiresAt) return send({ error: 'Developer API access is not active. Activate Plus/Pro or purchase a Developer API pass first.' }, 403);
      const { count, error: countError } = await db.from('developer_api_keys')
        .select('id', { count: 'exact', head: true }).eq('user_id', user.id).is('revoked_at', null);
      if (countError) return send({ error: 'Could not check your active API keys.' }, 500);
      if ((count ?? 0) >= 5) return send({ error: 'You can have up to five active Developer API keys. Revoke one before creating another.' }, 409);
      const name = String(body.name ?? 'Default key').trim().slice(0, 80) || 'Default key';
      const bytes = new Uint8Array(32);
      crypto.getRandomValues(bytes);
      const secret = 'af_live_' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
      const prefix = secret.slice(0, 16);
      const { data: key, error } = await db.from('developer_api_keys').insert({
        user_id: user.id, name, key_prefix: prefix, key_hash: await hash(secret)
      }).select('id,name,key_prefix,created_at').single();
      if (error || !key) {
        console.error('Developer API key creation failed:', error?.message);
        return send({ error: 'Could not create your Developer API key.' }, 500);
      }
      return send({ key: secret, record: key, access_expires_at: expiresAt, warning: 'Copy this key now. It will not be shown again.' });
    }

    if (action === 'revoke') {
      const id = String(body.id ?? '');
      if (!/^[0-9a-f-]{36}$/i.test(id)) return send({ error: 'Choose a valid API key.' }, 400);
      const { data, error } = await db.from('developer_api_keys')
        .update({ revoked_at: new Date().toISOString() }).eq('id', id).eq('user_id', user.id)
        .is('revoked_at', null).select('id').maybeSingle();
      if (error) return send({ error: 'Could not revoke the API key.' }, 500);
      if (!data) return send({ error: 'That key is already revoked or does not belong to this account.' }, 404);
      return send({ revoked: true, id });
    }

    return send({ error: 'Unknown Developer API key action.' }, 400);
  } catch (error) {
    console.error('developer-api-keys failed:', error);
    return send({ error: 'The Developer API key service is temporarily unavailable.' }, 500);
  }
});