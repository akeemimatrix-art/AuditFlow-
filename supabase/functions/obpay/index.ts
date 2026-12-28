import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const API = 'https://obpay.online/api/public/v1';
const FX_API = 'https://v6.exchangerate-api.com/v6/latest/USD';
const SITE = 'https://auditflow-ntx3.onrender.com/index.html';
const markets: Record<string, [string, string]> = {
  UG: ['UGX', '256'], KE: ['KES', '254'], TZ: ['TZS', '255'],
  BI: ['BIF', '257'], RW: ['RWF', '250'], NG: ['NGN', '234'],
  GH: ['GHS', '233'], SN: ['XOF', '221'], ZM: ['ZMW', '260'],
  SL: ['SLE', '232'], CD: ['CDF', '243'], CM: ['XAF', '237']
};
const currencyNames: Record<string, string> = {
  UGX: 'Ugandan Shilling', KES: 'Kenyan Shilling', TZS: 'Tanzanian Shilling',
  BIF: 'Burundian Franc', RWF: 'Rwandan Franc', NGN: 'Nigerian Naira',
  GHS: 'Ghanaian Cedi', XOF: 'West African CFA Franc', ZMW: 'Zambian Kwacha',
  SLE: 'Sierra Leonean Leone', CDF: 'Congolese Franc', XAF: 'Central African CFA Franc',
  USD: 'US Dollar'
};
const roundingUnits: Record<string, number> = {
  UGX: 1000, KES: 10, TZS: 1000, BIF: 100, RWF: 100, NGN: 100,
  GHS: 1, XOF: 100, ZMW: 1, SLE: 1, CDF: 100, XAF: 100
};
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS'
};
const send = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, 'Content-Type': 'application/json' }
});
type RateCache = { rates: Record<string, number>; updatedAt: number; validUntil: number };
let rateCache: RateCache | null = null;
const RATE_CACHE_MS = 12 * 60 * 60 * 1000;

const configuredLocalPrice = (currency: string) => {
  let prices: Record<string, number> = {};
  try { prices = JSON.parse(Deno.env.get('LOCAL_PRICES') ?? '{}'); }
  catch { console.error('LOCAL_PRICES is not valid JSON.'); }
  const legacy = currency === 'UGX' ? Deno.env.get('CREDIT_PRICE_UGX') : undefined;
  const value = Number(prices[currency] ?? legacy ?? 0);
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
};

const getExchangeRates = async (db: any) => {
  if (rateCache && rateCache.validUntil > Date.now()) return rateCache;
  const { data: key, error: keyError } = await db.rpc('get_exchangerate_api_key');
  if (keyError || typeof key !== 'string' || !key.trim()) {
    console.error('Exchange-rate credential is not available to the payment function.');
    throw new Error('Local-currency rates are not configured. Please select card payment or contact support.');
  }
  const response = await fetch(FX_API, {
    method: 'GET',
    headers: { Authorization: 'Bearer ' + key.trim(), Accept: 'application/json' },
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) {
    console.error('ExchangeRate-API returned HTTP', response.status);
    throw new Error('The currency-rate service is temporarily unavailable. Please retry or select card payment.');
  }
  const payload: any = await response.json().catch(() => null);
  const rawRates = payload?.conversion_rates;
  if (payload?.result !== 'success' || !rawRates || typeof rawRates !== 'object') {
    const reason = String(payload?.['error-type'] ?? 'invalid-response').slice(0, 80);
    console.error('ExchangeRate-API response was not successful:', reason);
    throw new Error('The currency-rate service could not provide rates. Please retry or select card payment.');
  }
  const rates: Record<string, number> = {};
  for (const [code, raw] of Object.entries(rawRates)) {
    const value = Number(raw);
    if (/^[A-Z]{3}$/.test(code) && Number.isFinite(value) && value > 0) rates[code] = value;
  }
  const updatedAt = Number(payload.time_last_update_unix) > 0
    ? Number(payload.time_last_update_unix) * 1000 : Date.now();
  rateCache = { rates, updatedAt, validUntil: Date.now() + RATE_CACHE_MS };
  return rateCache;
};

const quoteFor = async (db: any, method: string, country: string) => {
  const card = method !== 'momo';
  if (card) {
    const price = Number(Deno.env.get('CREDIT_PRICE_USD') ?? '9');
    if (!Number.isFinite(price) || price <= 0) throw new Error('The USD credit price is not configured.');
    return { price, currency: 'USD', currency_name: currencyNames.USD, source: 'configured' };
  }
  const market = markets[country];
  if (!market) throw new Error('Choose a listed country, or pay by card.');
  const currency = market[0];
  const manualPrice = configuredLocalPrice(currency);
  if (manualPrice > 0) {
    return { price: manualPrice, currency, currency_name: currencyNames[currency], source: 'configured' };
  }
  const usdPrice = Number(Deno.env.get('CREDIT_PRICE_USD') ?? '9');
  if (!Number.isFinite(usdPrice) || usdPrice <= 0) throw new Error('The USD credit price is not configured.');
  const rates = await getExchangeRates(db);
  const rate = Number(rates.rates[currency]);
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error('The exchange-rate provider does not currently support ' + currency + '. Please select card payment.');
  }
  const unit = roundingUnits[currency] ?? 1;
  const price = Math.max(unit, Math.round((usdPrice * rate) / unit) * unit);
  if (!Number.isSafeInteger(price) || price <= 0) throw new Error('The converted local price is invalid. Please contact support.');
  return {
    price, currency, currency_name: currencyNames[currency] ?? currency,
    source: 'exchange-rate', exchange_rate: rate,
    rate_updated_at: new Date(rates.updatedAt).toISOString()
  };
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return send({ error: 'Use POST.' }, 405);
  const base = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!base || !serviceKey) return send({ error: 'Payment service is not configured.' }, 503);
  const db = createClient(base, serviceKey);
  const apiKey = Deno.env.get('OBPAY_SECRET_KEY');
  const auth = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };

  const settle = async (order: any) => {
    const res = await fetch(`${API}/transactions/${encodeURIComponent(order.reference)}`, {
      headers: auth, signal: AbortSignal.timeout(20000)
    }).catch(() => null);
    if (!res?.ok) return false;
    const text = await res.text();
    let j: any = {};
    try { j = JSON.parse(text); } catch { /* recorded below */ }
    const t = j.data ?? j;
    const paid = j.success !== false && t.status === 'success' && t.reference === order.reference
      && (t.type === undefined || t.type === 'collection')
      && Number(t.amount) === order.amount && t.currency === order.currency;
    await db.from('payment_events').insert({ verified: paid, header_names: 'lookup', body: text.slice(0, 4000) });
    if (!paid) return false;
    const { error } = await db.rpc('grant_credits', {
      p_user: order.user_id, p_credits: order.credits, p_ref: order.reference
    });
    if (error) return false;
    await db.from('payment_orders').update({ status: 'paid' }).eq('reference', order.reference);
    return true;
  };

  if (new URL(req.url).searchParams.has('hook')) {
    const p: any = await req.json().catch(() => ({}));
    const { data: order } = await db.from('payment_orders').select('*')
      .eq('reference', String(p?.data?.reference ?? p?.reference ?? '')).maybeSingle();
    if (!order || order.status === 'paid' || !apiKey) return send({ received: true });
    return (await settle(order)) ? send({ received: true }) : send({ error: 'Not confirmed yet.' }, 409);
  }

  const { data: { user } } = await db.auth.getUser(req.headers.get('Authorization')?.replace('Bearer ', '') ?? '');
  if (!user) return send({ error: 'Log in first.' }, 401);
  const { method, country, phone, credits, quote, check } = await req.json().catch(() => ({}));

  if (check) {
    if (!apiKey) return send({ error: 'Payments are not set up yet.' }, 503);
    const { data: pending } = await db.from('payment_orders').select('*')
      .eq('user_id', user.id).eq('status', 'pending')
      .order('created_at', { ascending: false }).limit(5);
    let added = 0;
    for (const order of pending ?? []) if (await settle(order)) added += order.credits;
    return send({ added });
  }

  const card = method !== 'momo';
  if (!card && !markets[country]) return send({ error: 'Choose a listed country, or pay by card.' }, 400);
  let quoteData: any;
  try { quoteData = await quoteFor(db, method, country); }
  catch (error) {
    const message = error instanceof Error ? error.message : 'Could not calculate the local-currency price.';
    return send({ error: message }, 503);
  }
  const { price, currency } = quoteData;
  if (quote) return send(quoteData);
  if (!apiKey) return send({ error: 'Payments are not set up yet.' }, 503);
  if (![1, 5, 10].includes(credits)) return send({ error: 'Choose 1, 5 or 10 credits.' }, 400);

  const market = markets[country];
  let number = '';
  if (!card) {
    number = String(phone ?? '').replace(/\D/g, '').replace(/^0/, market![1]);
    if (!number.startsWith(market![1]) || number.length < 10 || number.length > 14) {
      return send({ error: 'Enter a mobile money number for that country.' }, 400);
    }
  }

  const { count } = await db.from('payment_orders').select('reference', { count: 'exact', head: true })
    .eq('user_id', user.id).gte('created_at', new Date(Date.now() - 3600000).toISOString());
  if ((count ?? 0) >= 5) return send({ error: 'Too many attempts. Try again in an hour.' }, 429);
  const order = {
    reference: 'AF_' + crypto.randomUUID().replaceAll('-', ''),
    user_id: user.id, credits, amount: price * credits, currency
  };
  if ((await db.from('payment_orders').insert(order)).error) return send({ error: 'Could not create the order.' }, 500);

  const common = {
    reference: order.reference, amount: order.amount, currency,
    customer_name: user.user_metadata?.full_name || 'AuditFlow customer',
    customer_email: user.email ?? '',
    callback_url: `${base}/functions/v1/obpay?hook=1`
  };
  const res = await fetch(`${API}${card ? '/services/cards' : '/collect'}`, {
    method: 'POST', headers: auth, signal: AbortSignal.timeout(25000),
    body: JSON.stringify(card
      ? { ...common, description: `AuditFlow AI: ${credits} credit(s)`, redirect_url: SITE }
      : { ...common, phone_number: number })
  }).catch(() => null);
  const result: any = await res?.json().catch(() => null);
  if (!res?.ok || !result?.success) {
    console.error('obpay create', res?.status, JSON.stringify(result));
    return send({ error: 'Payment not confirmed. Do not pay again until you have checked your statement.' }, 502);
  }
  const url = String(result.data?.checkout_url ?? '');
  if (url.startsWith('https://')) return send({ checkout_url: url });
  if (card) return send({ error: 'Secure checkout is unavailable.' }, 502);
  return send({ message: 'Approve the payment on your phone, then reload this page.' });
});
