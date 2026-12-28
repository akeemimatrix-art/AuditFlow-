import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const API = 'https://obpay.online/api/public/v1';
const FX_API = 'https://v6.exchangerate-api.com/v6/latest/USD';
const SITE = 'https://auditflow-ntx3.onrender.com/credits.html?payment=return';
const CREDIT_USD = Number(Deno.env.get('CREDIT_PRICE_USD') ?? '9');
const API_ACCESS_USD: Record<number, number> = { 30: 9, 90: 24, 365: 79 }; // Initial USD prices; adjust before launch if desired.\nconst PLAN_USD: Record<string, Record<string, number>> = {
  plus: { monthly: 19, yearly: 205.20 },
  pro: { monthly: 49, yearly: 529.20 }
};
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
    if (!Number.isFinite(CREDIT_USD) || CREDIT_USD <= 0) throw new Error('The USD credit price is not configured.');
    return { price: CREDIT_USD, currency: 'USD', currency_name: currencyNames.USD, source: 'configured' };
  }
  const market = markets[country];
  if (!market) throw new Error('Choose a listed country, or pay by card.');
  const currency = market[0];
  const manualPrice = configuredLocalPrice(currency);
  if (manualPrice > 0) {
    return { price: manualPrice, currency, currency_name: currencyNames[currency], source: 'configured' };
  }
  if (!Number.isFinite(CREDIT_USD) || CREDIT_USD <= 0) throw new Error('The USD credit price is not configured.');
  const rates = await getExchangeRates(db);
  const rate = Number(rates.rates[currency]);
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error('The exchange-rate provider does not currently support ' + currency + '. Please select card payment.');
  }
  const unit = roundingUnits[currency] ?? 1;
  const price = Math.max(unit, Math.round((CREDIT_USD * rate) / unit) * unit);
  if (!Number.isSafeInteger(price) || price <= 0) throw new Error('The converted local price is invalid. Please contact support.');
  return {
    price, currency, currency_name: currencyNames[currency] ?? currency,
    source: 'exchange-rate', exchange_rate: rate,
    rate_updated_at: new Date(rates.updatedAt).toISOString()
  };
};

const quotePlanFor = async (db: any, method: string, country: string, plan: string, cycle: string) => {
  const usdPrice = PLAN_USD[plan]?.[cycle];
  if (!usdPrice) throw new Error('Choose a valid Plus or Pro billing period.');
  if (method !== 'momo') {
    return { price: usdPrice, currency: 'USD', currency_name: currencyNames.USD, source: 'configured', plan, billing_cycle: cycle };
  }
  const market = markets[country];
  if (!market) throw new Error('Choose a listed country, or pay by card.');
  const currency = market[0];
  const rates = await getExchangeRates(db);
  const rate = Number(rates.rates[currency]);
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error('The exchange-rate provider does not currently support ' + currency + '. Please select card payment.');
  }
  const unit = roundingUnits[currency] ?? 1;
  const price = Math.max(unit, Math.round((usdPrice * rate) / unit) * unit);
  if (!Number.isSafeInteger(price) || price <= 0) throw new Error('The converted plan price is invalid. Please contact support.');
  return {
    price, currency, currency_name: currencyNames[currency] ?? currency,
    source: 'exchange-rate', exchange_rate: rate,
    rate_updated_at: new Date(rates.updatedAt).toISOString(),
    plan, billing_cycle: cycle
  };
};

const quoteApiFor = async (db: any, method: string, country: string, days: number) => {
  const usdPrice = API_ACCESS_USD[days];
  if (!usdPrice) throw new Error('Choose a 30, 90 or 365 day Developer API pass.');
  if (method !== 'momo') {
    return { price: usdPrice, currency: 'USD', currency_name: currencyNames.USD, source: 'configured', developer_api_days: days };
  }
  const market = markets[country];
  if (!market) throw new Error('Choose a listed country, or pay by card.');
  const currency = market[0];
  const rates = await getExchangeRates(db);
  const rate = Number(rates.rates[currency]);
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('The exchange-rate provider does not currently support ' + currency + '.');
  const unit = roundingUnits[currency] ?? 1;
  const price = Math.max(unit, Math.round((usdPrice * rate) / unit) * unit);
  if (!Number.isSafeInteger(price) || price <= 0) throw new Error('The converted API pass price is invalid.');
  return { price, currency, currency_name: currencyNames[currency] ?? currency, source: 'exchange-rate', exchange_rate: rate, rate_updated_at: new Date(rates.updatedAt).toISOString(), developer_api_days: days };
};

const providerPayment = async (order: any, apiKey: string) => {
  const res = await fetch(`${API}/transactions/${encodeURIComponent(order.reference)}`, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(20000)
  }).catch(() => null);
  if (!res?.ok) return { paid: false, failed: false, status: 'unavailable' };
  const payload: any = await res.json().catch(() => null);
  const transaction = payload?.data ?? payload ?? {};
  const status = String(transaction.status ?? '').toLowerCase();
  const matches = payload?.success !== false
    && transaction.reference === order.reference
    && Number(transaction.amount) === Number(order.amount)
    && transaction.currency === order.currency;
  const paid = matches && status === 'success';
  const failed = matches && ['failed','failure','cancelled','canceled','expired','rejected'].includes(status);
  return { paid, failed, status };
};

const settleOrder = async (db: any, order: any, kind: 'credit' | 'plan' | 'api', apiKey: string) => {
  const verified = await providerPayment(order, apiKey);
  const table = kind === 'plan' ? 'plan_orders' : kind === 'api' ? 'developer_api_orders' : 'payment_orders';
  if (!verified.paid) {
    if (verified.failed) {
      const { error } = await db.from(table).update({ status: 'failed' })
        .eq('reference', order.reference).eq('status', 'pending');
      if (error) console.error('Could not mark failed payment order:', error.message);
    }
    return false;
  }

  const rpc = kind === 'plan' ? 'activate_plan_order' : kind === 'api' ? 'activate_developer_api_order' : 'settle_credit_order';
  const { data, error } = await db.rpc(rpc, { p_reference: order.reference });
  if (error || data !== true) {
    console.error('Verified payment could not be fulfilled:', kind, order.reference, error?.message ?? 'RPC returned false');
    return false;
  }

  const eventSummary = JSON.stringify({
    reference: order.reference, kind, status: 'success',
    amount: Number(order.amount), currency: order.currency
  });
  const { error: eventError } = await db.from('payment_events').insert({
    verified: true, header_names: 'verified-provider-lookup', body: eventSummary
  });
  if (eventError) console.error('Could not save payment verification event:', eventError.message);
  return true;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return send({ error: 'Use POST.' }, 405);

  const base = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!base || !serviceKey) return send({ error: 'Payment service is not configured.' }, 503);
  const db = createClient(base, serviceKey);
  const apiKey = Deno.env.get('OBPAY_SECRET_KEY');
  const authHeaders = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };

  // The provider callback is unauthenticated by design. Its payload is never trusted;
  // every callback is cross-checked against ObPay's transaction lookup API.
  if (new URL(req.url).searchParams.has('hook')) {
    const payload: any = await req.json().catch(() => ({}));
    const reference = String(payload?.data?.reference ?? payload?.reference ?? '');
    if (!reference || !apiKey) return send({ received: true });
    const { data: creditOrder } = await db.from('payment_orders').select('*').eq('reference', reference).maybeSingle();
    if (creditOrder) {
      if (creditOrder.status === 'paid') return send({ received: true });
      return (await settleOrder(db, creditOrder, 'credit', apiKey))
        ? send({ received: true })
        : send({ error: 'Payment is not confirmed yet.' }, 409);
    }
    const { data: planOrder } = await db.from('plan_orders').select('*').eq('reference', reference).maybeSingle();
    if (planOrder) {
      if (planOrder.status === 'paid') return send({ received: true });
      return (await settleOrder(db, planOrder, 'plan', apiKey))
        ? send({ received: true })
        : send({ error: 'Payment is not confirmed yet.' }, 409);
    }
    const { data: apiOrder } = await db.from('developer_api_orders').select('*').eq('reference', reference).maybeSingle();
    if (!apiOrder || apiOrder.status === 'paid') return send({ received: true });
    return (await settleOrder(db, apiOrder, 'api', apiKey))
      ? send({ received: true })
      : send({ error: 'Payment is not confirmed yet.' }, 409);
  }

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const { data: authData, error: authError } = await db.auth.getUser(token);
  if (authError || !authData?.user) return send({ error: 'Create an account or log in before purchasing.' }, 401);
  const user = authData.user;
  const body: any = await req.json().catch(() => ({}));
  const { method, country, phone, credits, quote, check } = body;

  if (check) {
    if (!apiKey) return send({ error: 'Payments are not set up yet.' }, 503);
    const [creditResult, planResult, apiResult] = await Promise.all([
      db.from('payment_orders').select('*').eq('user_id', user.id).eq('status', 'pending')
        .order('created_at', { ascending: false }).limit(20),
      db.from('plan_orders').select('*').eq('user_id', user.id).eq('status', 'pending')
        .order('created_at', { ascending: false }).limit(20),
      db.from('developer_api_orders').select('*').eq('user_id', user.id).eq('status', 'pending')
        .order('created_at', { ascending: false }).limit(20)
    ]);
    if (creditResult.error || planResult.error || apiResult.error) return send({ error: 'Could not check your pending payments. Please retry.' }, 500);

    // Reconcile pending orders concurrently so a customer's earlier payments are not
    // blocked behind a slow status lookup for another reference.
    const creditOrders = creditResult.data ?? [];
    const planOrders = planResult.data ?? [];
    const apiOrders = apiResult.data ?? [];
    const [creditResults, planResults, apiResults] = await Promise.all([
      Promise.all(creditOrders.map(order => settleOrder(db, order, 'credit', apiKey))),
      Promise.all(planOrders.map(order => settleOrder(db, order, 'plan', apiKey))),
      Promise.all(apiOrders.map(order => settleOrder(db, order, 'api', apiKey)))
    ]);
    const added = creditOrders.reduce((sum, order, index) =>
      sum + (creditResults[index] ? Number(order.credits) : 0), 0);
    const activated = planOrders
      .filter((order, index) => planResults[index])
      .map(order => String(order.plan).toUpperCase());
    const apiAccessActivated = apiOrders.filter((order, index) => apiResults[index]).map(order => Number(order.access_days));
    return send({ added, activated, apiAccessActivated, checked: creditOrders.length + planOrders.length + apiOrders.length });
  }

  const apiDays = Number(body.developer_api_days ?? 0);
  if (apiDays) {
    if (!Object.prototype.hasOwnProperty.call(API_ACCESS_USD, apiDays)) return send({ error: 'Choose a 30, 90 or 365 day Developer API pass.' }, 400);
    if (method === 'momo' && !markets[country]) return send({ error: 'Choose a country that supports mobile money, or pay by card.' }, 400);
    let quoteData: any;
    try { quoteData = await quoteApiFor(db, method, country, apiDays); }
    catch (error) {
      const message = error instanceof Error ? error.message : 'Could not calculate the API pass price.';
      return send({ error: message }, 503);
    }
    if (quote) return send(quoteData);
    if (!apiKey) return send({ error: 'Payments are not set up yet.' }, 503);
    let apiPhone = '';
    if (method === 'momo') {
      const market = markets[country];
      apiPhone = String(phone ?? '').replace(/\\D/g, '').replace(/^0/, market[1]);
      if (!apiPhone.startsWith(market[1]) || apiPhone.length < 10 || apiPhone.length > 14) {
        return send({ error: 'Enter a mobile money number for that country.' }, 400);
      }
    }
    const { count: recentApiOrders } = await db.from('developer_api_orders')
      .select('reference', { count: 'exact', head: true }).eq('user_id', user.id)
      .gte('created_at', new Date(Date.now() - 3600000).toISOString());
    if ((recentApiOrders ?? 0) >= 5) return send({ error: 'Too many Developer API payment attempts. Try again in an hour.' }, 429);
    const order = {
      reference: 'API_' + crypto.randomUUID().replaceAll('-', ''),
      user_id: user.id, access_days: apiDays, amount: quoteData.price, currency: quoteData.currency
    };
    const { error: orderError } = await db.from('developer_api_orders').insert(order);
    if (orderError) {
      console.error('Could not create Developer API order:', orderError.message);
      return send({ error: 'Could not create the Developer API order. Please retry.' }, 500);
    }
    const common = {
      reference: order.reference, amount: order.amount, currency: order.currency,
      customer_name: user.user_metadata?.full_name || 'AuditFlow customer',
      customer_email: user.email ?? '',
      callback_url: `${base}/functions/v1/obpay?hook=1`
    };
    const card = method !== 'momo';
    const paymentResponse = await fetch(`${API}${card ? '/services/cards' : '/collect'}`, {
      method: 'POST', headers: authHeaders, signal: AbortSignal.timeout(25000),
      body: JSON.stringify(card
        ? { ...common, description: `AuditFlow Developer API · ${apiDays} days`, redirect_url: SITE }
        : { ...common, phone_number: apiPhone })
    }).catch(() => null);
    const result: any = await paymentResponse?.json().catch(() => null);
    if (!paymentResponse?.ok || !result?.success) {
      console.error('obpay Developer API create', paymentResponse?.status, JSON.stringify(result));
      return send({ error: 'Payment could not be confirmed as started. Do not pay again until you check your payment status.' }, 502);
    }
    const checkoutUrl = String(result.data?.checkout_url ?? '');
    if (checkoutUrl.startsWith('https://')) return send({ checkout_url: checkoutUrl, reference: order.reference });
    if (card) return send({ error: 'Secure card checkout is unavailable.' }, 502);
    return send({ message: 'Approve the payment request on your phone. Keep this page open while AuditFlow checks for confirmation.', reference: order.reference });
  }

  const plan = String(body.plan ?? '').toLowerCase();
  const cycle = String(body.billing_cycle ?? '').toLowerCase();
  if (plan) {
    if (!['plus','pro'].includes(plan) || !['monthly','yearly'].includes(cycle)) {
      return send({ error: 'Choose a valid Plus or Pro plan and billing period.' }, 400);
    }
    if (method === 'momo' && !markets[country]) return send({ error: 'Choose a country that supports mobile money, or pay by card.' }, 400);
    let quoteData: any;
    try { quoteData = await quotePlanFor(db, method, country, plan, cycle); }
    catch (error) {
      const message = error instanceof Error ? error.message : 'Could not calculate the plan price.';
      return send({ error: message }, 503);
    }
    if (quote) return send(quoteData);
    if (!apiKey) return send({ error: 'Payments are not set up yet.' }, 503);

    let planPhoneNumber = '';
    if (method === 'momo') {
      const market = markets[country];
      planPhoneNumber = String(phone ?? '').replace(/\D/g, '').replace(/^0/, market[1]);
      if (!planPhoneNumber.startsWith(market[1]) || planPhoneNumber.length < 10 || planPhoneNumber.length > 14) {
        return send({ error: 'Enter a mobile money number for that country.' }, 400);
      }
    }

    const { count: recentPlans } = await db.from('plan_orders')
      .select('reference', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .gte('created_at', new Date(Date.now() - 3600000).toISOString());
    if ((recentPlans ?? 0) >= 5) return send({ error: 'Too many plan payment attempts. Try again in an hour.' }, 429);

    const order = {
      reference: 'PL_' + crypto.randomUUID().replaceAll('-', ''),
      user_id: user.id, plan, billing_cycle: cycle,
      amount: quoteData.price, currency: quoteData.currency
    };
    const { error: orderError } = await db.from('plan_orders').insert(order);
    if (orderError) {
      console.error('Could not create plan order:', orderError.message);
      return send({ error: 'Could not create the plan order. Please retry.' }, 500);
    }

    const common = {
      reference: order.reference, amount: order.amount, currency: order.currency,
      customer_name: user.user_metadata?.full_name || 'AuditFlow customer',
      customer_email: user.email ?? '',
      callback_url: `${base}/functions/v1/obpay?hook=1`
    };
    const card = method !== 'momo';
    const paymentResponse = await fetch(`${API}${card ? '/services/cards' : '/collect'}`, {
      method: 'POST', headers: authHeaders, signal: AbortSignal.timeout(25000),
      body: JSON.stringify(card
        ? { ...common, description: `AuditFlow ${plan.toUpperCase()} ${cycle} plan`, redirect_url: SITE }
        : { ...common, phone_number: planPhoneNumber })
    }).catch(() => null);
    const result: any = await paymentResponse?.json().catch(() => null);
    if (!paymentResponse?.ok || !result?.success) {
      console.error('obpay plan create', paymentResponse?.status, JSON.stringify(result));
      return send({ error: 'Payment could not be confirmed as started. Do not pay again until you check your payment status.' }, 502);
    }
    const checkoutUrl = String(result.data?.checkout_url ?? '');
    if (checkoutUrl.startsWith('https://')) return send({ checkout_url: checkoutUrl, reference: order.reference });
    if (card) return send({ error: 'Secure card checkout is unavailable.' }, 502);
    return send({ message: 'Approve the payment request on your phone. Keep this page open while AuditFlow checks for confirmation.', reference: order.reference });
  }

  const card = method !== 'momo';
  if (!card && !markets[country]) return send({ error: 'Choose a listed country, or pay by card.' }, 400);
  let quoteData: any;
  try { quoteData = await quoteFor(db, method, country); }
  catch (error) {
    const message = error instanceof Error ? error.message : 'Could not calculate the local-currency price.';
    return send({ error: message }, 503);
  }
  if (quote) return send(quoteData);
  if (!apiKey) return send({ error: 'Payments are not set up yet.' }, 503);
  if (![1, 5, 10].includes(credits)) return send({ error: 'Choose 1, 5 or 10 credits.' }, 400);

  const market = markets[country];
  let number = '';
  if (!card) {
    number = String(phone ?? '').replace(/\D/g, '').replace(/^0/, market[1]);
    if (!number.startsWith(market[1]) || number.length < 10 || number.length > 14) {
      return send({ error: 'Enter a mobile money number for that country.' }, 400);
    }
  }

  const { count: recentOrders } = await db.from('payment_orders').select('reference', { count: 'exact', head: true })
    .eq('user_id', user.id).gte('created_at', new Date(Date.now() - 3600000).toISOString());
  if ((recentOrders ?? 0) >= 5) return send({ error: 'Too many payment attempts. Try again in an hour.' }, 429);

  const order = {
    reference: 'AF_' + crypto.randomUUID().replaceAll('-', ''),
    user_id: user.id, credits, amount: quoteData.price, currency: quoteData.currency
  };
  const { error: insertError } = await db.from('payment_orders').insert(order);
  if (insertError) return send({ error: 'Could not create the order.' }, 500);

  const common = {
    reference: order.reference, amount: order.amount, currency: order.currency,
    customer_name: user.user_metadata?.full_name || 'AuditFlow customer',
    customer_email: user.email ?? '',
    callback_url: `${base}/functions/v1/obpay?hook=1`
  };
  const res = await fetch(`${API}${card ? '/services/cards' : '/collect'}`, {
    method: 'POST', headers: authHeaders, signal: AbortSignal.timeout(25000),
    body: JSON.stringify(card
      ? { ...common, description: `AuditFlow AI: ${credits} credit(s)`, redirect_url: SITE }
      : { ...common, phone_number: number })
  }).catch(() => null);
  const providerResult: any = await res?.json().catch(() => null);
  if (!res?.ok || !providerResult?.success) {
    console.error('obpay credit create', res?.status, JSON.stringify(providerResult));
    return send({ error: 'Payment not confirmed. Do not pay again until you have checked your statement.' }, 502);
  }
  const checkoutUrl = String(providerResult.data?.checkout_url ?? '');
  if (checkoutUrl.startsWith('https://')) return send({ checkout_url: checkoutUrl, reference: order.reference });
  if (card) return send({ error: 'Secure checkout is unavailable.' }, 502);
  return send({ message: 'Approve the payment on your phone. Keep this page open while AuditFlow checks for confirmation.', reference: order.reference });
});
