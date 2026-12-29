import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { unzipSync, strFromU8 } from 'npm:fflate@0.8.3';
import { packChecks } from './rules.ts';
import { createRuleFindingBridge } from './rule-bridge.ts';
import { classifySensitiveZipPath, isIgnoredZipPath, isSafeZipEntryAttributes, isSupportedAuditPath, maxBytesForAuditPath, normalizeZipEntryPath, MAX_ARCHIVE_ENTRIES, MAX_ANALYSED_FILES, MAX_EXPANDED_BYTES } from './zip-safety.ts';
import { buildCodebaseCacheKey, interpretCodebaseClaim } from './codebase-cache.ts';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage', 'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS' };
const send = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const hex = async (data: BufferSource) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (b) => b.toString(16).padStart(2, '0')).join('');

// [category, penalty, title, pattern]
const rules: [string, number, string, RegExp][] = [
  ['Security', 25, 'Private key in source', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['Security', 25, 'Cloud or API key in source', /AKIA[0-9A-Z]{16}|sk_live_[0-9a-zA-Z]{16,}|whsec_\w{20,}|AIza[\w-]{35}|gsk_\w{30,}|ghp_\w{36}|sb_secret_[\w-]{20,}/],
  ['Security', 15, 'Possible hard-coded password or token', /(password|passwd|secret|api_?key|token)["']?\s*[:=]\s*["'][^"'\s]{8,}["']/i],
  ['Security', 15, 'SQL built from variables', /\b(SELECT .+ FROM|INSERT INTO|UPDATE \w+ SET|DELETE FROM)\b.*(\$\{|["']\s*\+)/i],
  ['Security', 10, 'Dynamic code execution', /\beval\s*\(|new Function\s*\(|shell\s*=\s*True/],
  ['Security', 10, 'TLS certificate checks disabled', /rejectUnauthorized\s*:\s*false|verify\s*=\s*False/],
  ['Security', 5, 'Raw HTML injection point', /\.innerHTML\s*\+?=|dangerouslySetInnerHTML/],
  ['Maintainability', 2, 'Unfinished TODO or FIXME', /\b(TODO|FIXME)\b/],
  ['Maintainability', 1, 'Debug logging left in', /console\.log\(/]
];
const secretRules = rules.slice(0, 3).map((r) => r[3]);
const skip = /(^|\/)(node_modules|\.git|dist|build|vendor|venv|__pycache__|\.next)\//;
const wanted = /\.(js|jsx|ts|tsx|mjs|cjs|py|php|rb|go|java|kt|swift|dart|cs|rs|sql|html|css|scss|vue|svelte|json|ya?ml|toml)$|(^|\/)requirements\.txt$/i;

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
    if (usageError || !requestCount) return send({ error: 'Developer API key is unavailable.' }, 401);
    if (requestCount > 120) return send({ error: 'Daily API request limit reached (120 requests per key). Try again tomorrow.' }, 429);
    user = { id: keyRow.user_id };
  } else {
    const { data: authData, error: authError } = await db.auth.getUser(token);
    if (authError || !authData?.user) return send({ error: 'Log in first.' }, 401);
    user = authData.user;
  }
  const { data: profile } = await db.from('profiles')
    .select('plan, plan_until').eq('id', user.id).maybeSingle();
  const candidatePlan = String(profile?.plan ?? 'free').toLowerCase();
  const expiry = profile?.plan_until ? Date.parse(profile.plan_until) : null;
  const planIsActive = !profile?.plan_until || (Number.isFinite(expiry) && expiry > Date.now());
  const plan = planIsActive && (candidatePlan === 'plus' || candidatePlan === 'pro') ? candidatePlan : 'free';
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
    if (!isSupportedAuditPath(safeName) || !wanted.test(safeName)) {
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
  const count = async (col: string, val: string) => (await db.from('audit_jobs').select('id', { count: 'exact', head: true }).eq(col, val).neq('status', 'failed').gte('created_at', since)).count ?? 0;
  const fail = async (message: string, status: number) => { await db.from('audit_jobs').update({ status: 'failed' }).eq('id', job.id); return send({ error: message }, status); };
  try {
    if (await count('user_id', user.id) > 3) return fail('You have used your 3 free previews for today.', 429);
    if (await count('ip_hash', ipHash) > 15) return fail('Too many previews from this network today.', 429);

    let total = 0, files = 0, seenEntries = 0, archiveRejected = '';
    const sensitiveFiles: Array<{ path: string; kind: string }> = [];
    const seenPaths = new Set<string>();
    const entries = isZip
      ? unzipSync(bytes, { filter: (f) => {
          seenEntries++;
          if (seenEntries > MAX_ARCHIVE_ENTRIES) {
            archiveRejected = 'The ZIP contains too many entries. Limit it to 1,000 files and folders.';
            return false;
          }
          const safePath = normalizeZipEntryPath(f.name);
          if (!safePath.ok) {
            archiveRejected = 'The ZIP contains an unsafe path (' + safePath.reason + '). Rebuild the archive using normal relative project paths.';
            return false;
          }
          const path = safePath.path;
          if (seenPaths.has(path)) {
            archiveRejected = 'The ZIP contains duplicate paths. Rebuild it so every file has a unique path.';
            return false;
          }
          seenPaths.add(path);
          if (!isSafeZipEntryAttributes(f.attrs)) {
            archiveRejected = 'The ZIP contains a symbolic link or special filesystem entry. Remove it and upload a regular project archive.';
            return false;
          }
          const sensitiveKind = classifySensitiveZipPath(path);
          if (sensitiveKind) {
            if (sensitiveFiles.length < 20) sensitiveFiles.push({ path, kind: sensitiveKind });
            return false;
          }
          if (isIgnoredZipPath(path) || !isSupportedAuditPath(path) || !wanted.test(path)) return false;
          const limit = maxBytesForAuditPath(path);
          if (!Number.isSafeInteger(f.originalSize) || f.originalSize < 0) {
            archiveRejected = 'The ZIP contains invalid file-size metadata.';
            return false;
          }
          if (f.originalSize > limit) {
            archiveRejected = 'A supported source file exceeds the per-file analysis limit (' + Math.round(limit / 1024) + ' KB). Exclude large generated files and retry.';
            return false;
          }
          if (files >= MAX_ANALYSED_FILES) {
            archiveRejected = 'The ZIP contains more than 500 supported source files. Exclude generated/vendor files and retry.';
            return false;
          }
          if (total + f.originalSize > MAX_EXPANDED_BYTES) {
            archiveRejected = 'The ZIP expands beyond the 8 MB source-analysis limit. Exclude generated/vendor files and retry.';
            return false;
          }
          if (f.originalSize > 1_000_000 && f.originalSize / Math.max(1, f.size) > 1000) {
            archiveRejected = 'The ZIP contains an unusually compressed entry. Rebuild the archive and retry.';
            return false;
          }
          files++;
          total += f.originalSize;
          return true;
        } })
      : (() => {
          files = 1;
          total = bytes.length;
          return { ['upload/' + safeName]: bytes };
        })();
    if (archiveRejected) return fail(archiveRejected, 400);
    if (!files) return fail('No readable source files were found in the upload. Include supported source files and exclude credentials, build output and vendor folders.', 400);

    const found = new Map<string, any>();
    const add = (
      category: string,
      penalty: number,
      title: string,
      path: string,
      line: number,
      snippet: string,
      metadata?: {
        rule_id: string;
        pack: string;
        description: string;
        severity: "low" | "medium" | "high";
        detection: "deterministic" | "heuristic";
        auto_fix_allowed: boolean;
        remediation: string;
        rule_version: string;
      }
    ) => {
      const key = metadata?.rule_id || title;
      const f = found.get(key) ?? {
        category,
        penalty,
        title,
        count: 0,
        value: `${path}:${line}`,
        description: `${category} check: ${title}.`,
        details: { items: [] }
      };
      f.count++;
      if (metadata) {
        f.rule_id = metadata.rule_id;
        f.pack = metadata.pack;
        f.severity = metadata.severity;
        f.detection = metadata.detection;
        f.auto_fix_allowed = metadata.auto_fix_allowed;
        f.remediation = metadata.remediation;
        f.rule_version = metadata.rule_version;
        f.description = metadata.description;
      }
      if (f.details.items.length < 3) f.details.items.push({ file: path, line, snippet });
      found.set(key, f);
    };
    sensitiveFiles.forEach(({ path, kind }) => {
      const title = kind === 'environment file'
        ? 'Environment file included in the upload'
        : kind === 'private key'
          ? 'Private key file included in the upload'
          : 'Credential file included in the upload';
      add('Security', 25, title, path, 1, '[file excluded; contents not read]');
    });
    const deps: { package: { name: string; ecosystem: string }; version: string }[] = [];
    const texts: Record<string, string> = {};
    for (const [path, data] of Object.entries(entries)) {
      const text = strFromU8(data);
      texts[path] = text;
      if (/package-lock\.json$/.test(path)) {
        try {
          for (const [k, v] of Object.entries<any>(JSON.parse(text).packages ?? {})) if (k && v.version) deps.push({ package: { name: k.split('node_modules/').pop()!, ecosystem: 'npm' }, version: v.version });
        } catch { /* unreadable lock file */ }
        continue;
      }
      if (/requirements\.txt$/.test(path)) for (const m of text.matchAll(/^([\w.-]+)==([\w.]+)/gm)) deps.push({ package: { name: m[1], ecosystem: 'PyPI' }, version: m[2] });
      const lines = text.split('\n');
      if (lines.length > 500 && !/\.(json|ya?ml)$/.test(path)) add('Maintainability', 3, 'Very large source file', path, 1, `${lines.length} lines`);
      lines.forEach((line, i) => {
        if (line.length > 1000) return;
        const snippet = secretRules.some((r) => r.test(line)) ? '[redacted]' : line.trim().slice(0, 160);
        for (const [category, penalty, title, pattern] of rules) if (pattern.test(line)) add(category, penalty, title, path, i + 1, snippet);
      });
    }
    // Evidence from pack rules is redacted the same way as line matches.
    const packs = packChecks(texts, createRuleFindingBridge(
      add,
      (snippet) => secretRules.some((r) => r.test(snippet))
    ));

    let depsChecked = false;
    if (deps.length) {
      const res = await fetch('https://api.osv.dev/v1/querybatch', { method: 'POST', body: JSON.stringify({ queries: deps.slice(0, 800) }), signal: AbortSignal.timeout(30000) }).catch(() => null);
      if (res?.ok) {
        depsChecked = true;
        const { results } = await res.json();
        results.forEach((r: any, i: number) => {
          if (!r.vulns?.length) return;
          const d = deps[i];
          add('Dependencies', 10, `Vulnerable package: ${d.package.name}@${d.version}`, d.package.name, 1, r.vulns.slice(0, 3).map((v: any) => v.id).join(', '));
        });
      }
    }

    const findings = [...found.values()].sort((a, b) => b.penalty - a.penalty);
    const score = (c: string) => Math.max(0, 100 - findings.filter((f) => f.category === c).reduce((s, f) => s + f.penalty * Math.min(f.count, 3), 0));
    const scores: Record<string, number> = { Security: score('Security'), Maintainability: score('Maintainability') };
    if (depsChecked) scores.Dependencies = score('Dependencies');
    for (const c of packs) scores[c] = score(c);
    const values = Object.values(scores);
    const preview = { url: name, overall: Math.round(values.reduce((s, n) => s + n, 0) / values.length), scores, total: findings.length, top: findings.slice(0, 3).map((f) => ({ title: f.title, value: f.value })) };
    const raw = await db.from('audit_raw').insert({ job_id: job.id, findings });
    if (raw.error) return fail('Could not save the audit findings.', 500);
    const update = await db.from('audit_jobs')
      .update({ status: 'preview_ready', preview, status_at: new Date().toISOString() })
      .eq('id', job.id);
    if (update.error) return fail('Could not save the audit preview.', 500);
    return send({ ...preview, job_id: job.id });
  } catch (e) {
    console.error('audit-code failed while scanning project:', e);
    return fail('Could not complete the codebase scan. Check that your ZIP is valid and contains supported source files.', 400);
  }
  } catch (error) {
    console.error('audit-code request setup failed:', error);
    return send({ error: 'The codebase scan could not start. Check your sign-in and connection, then retry.' }, 500);
  }
});
