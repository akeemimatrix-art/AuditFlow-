(() => {
  const $ = id => document.getElementById(id);
  const client = window.auditFlowSupabase || null;
  if (!client) {
    $("checkout-message").textContent = "Secure account service could not be loaded. Refresh and try again.";
    return;
  }

  const params = new URLSearchParams(location.search);
  const requestedPlan = String(params.get("plan") || "").toLowerCase();
  const requestedCycle = String(params.get("cycle") || "monthly").toLowerCase();
  const planMode = params.get("purchase") === "plan"
    && ["plus","pro"].includes(requestedPlan)
    && ["monthly","yearly"].includes(requestedCycle);
  const requestedDays = Number(params.get("days") || 0);
  const apiMode = params.get("purchase") === "api" && [30, 90, 365].includes(requestedDays);
  const purchase = planMode
    ? { kind: "plan", plan: requestedPlan, cycle: requestedCycle }
    : apiMode ? { kind: "api", days: requestedDays }
    : { kind: "credits" };
  const state = { credits: 1, price: null, currency: null, pollTimer: null, pollCount: 0 };
  const markets = ["UG","KE","TZ","BI","RW","NG","GH","SN","ZM","SL","CD","CM"];
  const countryCurrencies = {
    UG:"UGX", KE:"KES", TZ:"TZS", BI:"BIF", RW:"RWF", NG:"NGN",
    GH:"GHS", SN:"XOF", ZM:"ZMW", SL:"SLE", CD:"CDF", CM:"XAF"
  };
  const errorText = async (error, fallback) => {
    try { return (await error?.context?.json?.())?.error || fallback; }
    catch { return fallback; }
  };
  const formatMoney = (amount, currency) => {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amount);
    } catch {
      return currency + " " + Number(amount).toLocaleString();
    }
  };
  const renderTotal = () => {
    const total = state.price === null ? null : state.price * (planMode || apiMode ? 1 : state.credits);
    $("checkout-total").textContent = total === null ? "Unavailable" : formatMoney(total, state.currency);
  };

  if (apiMode) {
    const term = requestedDays + " days";
    document.title = "Developer API Access — AuditFlow AI";
    $("checkout-title").textContent = "Developer API access";
    $("checkout-subtitle").textContent = "One-time access for " + term + ". No automatic renewal.";
    $("purchase-title").textContent = "Developer API pass";
    $("purchase-description").textContent = term + " of API access · includes one secure key with API usage controls.";
    $("pack-options").hidden = true;
    $("checkout-price-label").textContent = "Price for " + term + " access";
    $("checkout-total-label").textContent = "Total to activate Developer API";
    $("checkout-submit").textContent = "Pay and activate API access";
    $("checkout-type-note").textContent = "One-time prepaid Developer API access for " + term + ". It extends any existing API pass expiry and never automatically renews. Active Plus or Pro subscribers already receive Developer API access.";
  } else if (planMode) {
    const title = requestedPlan === "plus" ? "Plus" : "Pro";
    const term = requestedCycle === "yearly" ? "1 year" : "1 month";
    document.title = "Activate " + title + " — AuditFlow AI";
    $("checkout-title").textContent = "Choose your " + title + " plan";
    $("checkout-subtitle").textContent = "Pay once to activate " + term + " of " + title + " access.";
    $("purchase-title").textContent = title + " plan checkout";
    $("purchase-description").textContent = title + " · " + term + " prepaid access · no automatic renewal.";
    $("pack-options").hidden = true;
    $("checkout-price-label").textContent = "Price for " + term + " access";
    $("checkout-total-label").textContent = "Total to activate plan";
    $("checkout-submit").textContent = "Pay and activate " + title;
    $("checkout-type-note").textContent =
      "This is a one-time payment for " + term + " of access. It will not automatically renew. " +
      "Your access is extended from any active plan expiry; a plan change takes effect when payment is confirmed.";
  }

  document.querySelectorAll("[data-credits]").forEach(button => {
    button.addEventListener("click", () => {
      state.credits = Number(button.dataset.credits);
      document.querySelectorAll("[data-credits]").forEach(item =>
        item.setAttribute("aria-pressed", String(item === button)));
      renderTotal();
    });
  });

  const setMethodOptions = () => {
    const country = $("checkout-country").value;
    const supported = markets.includes(country);
    const momo = $("checkout-method").querySelector('option[value="momo"]');
    momo.disabled = !supported;
    momo.textContent = supported
      ? `Mobile money (${countryCurrencies[country]})`
      : "Mobile money (not available in this country)";
    if (!supported && $("checkout-method").value === "momo") $("checkout-method").value = "card";
    const mobile = $("checkout-method").value === "momo";
    $("checkout-phone-field").hidden = !mobile;
    $("checkout-phone").required = mobile;
  };

  const quoteBody = () => {
    const common = { method: $("checkout-method").value, country: $("checkout-country").value, quote: true };
    return planMode
      ? { ...common, plan: purchase.plan, billing_cycle: purchase.cycle }
      : apiMode ? { ...common, developer_api_days: purchase.days }
      : common;
  };

  const refreshQuote = async () => {
    state.price = null;
    state.currency = null;
    $("checkout-unit-price").textContent = "Checking price…";
    renderTotal();
    const country = $("checkout-country").value;
    if (!country) {
      $("checkout-unit-price").textContent = "Choose country";
      return;
    }
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData?.session) {
      $("checkout-unit-price").textContent = "Create account or log in to view price";
      $("checkout-message").textContent = "An account is required before checkout.";
      return;
    }
    try {
      const { data, error } = await client.functions.invoke("obpay", { body: quoteBody() });
      if (error) {
        $("checkout-unit-price").textContent = "Unavailable";
        $("checkout-message").textContent = await errorText(error, "Could not retrieve the current price.");
        return;
      }
      if (!data || !Number.isFinite(Number(data.price)) || Number(data.price) <= 0) {
        $("checkout-unit-price").textContent = "Unavailable";
        $("checkout-message").textContent = data?.error || "This payment method has no configured price.";
        return;
      }
      state.price = Number(data.price);
      state.currency = data.currency;
      $("checkout-unit-price").textContent = formatMoney(state.price, state.currency);
      renderTotal();
    } catch (error) {
      console.error("ObPay quote failed", error);
      $("checkout-unit-price").textContent = "Unavailable";
      $("checkout-message").textContent = "Could not retrieve the current price. Try again.";
    }
  };

  const refreshAccountStatus = async () => {
    const { data: authData } = await client.auth.getUser();
    if (!authData?.user) return;
    const { data: profile } = await client.from("profiles")
      .select("credits,plan,plan_started,plan_until").eq("id", authData.user.id).maybeSingle();
    if (!profile) return;
    const until = profile.plan_until ? new Date(profile.plan_until) : null;
    const isActive = ["plus","pro"].includes(String(profile.plan || "").toLowerCase())
      && until && until.getTime() > Date.now();
    if (params.get("payment") === "return") {
      const { data: passes } = await client.from("developer_api_passes").select("expires_at")
        .eq("user_id", authData.user.id).gt("expires_at", new Date().toISOString()).order("expires_at", { ascending: false }).limit(1);
      const apiUntil = passes?.[0]?.expires_at ? new Date(passes[0].expires_at) : null;
      $("checkout-message").textContent = isActive
        ? String(profile.plan).toUpperCase() + " is active until " + until.toLocaleDateString() + "."
        : apiUntil ? "Developer API access is active until " + apiUntil.toLocaleDateString() + "."
        : "Your account currently has " + profile.credits + " available credit(s). Payment confirmation is checked automatically.";
    }
  };

  $("checkout-country").addEventListener("change", () => {
    setMethodOptions();
    refreshQuote();
  });
  $("checkout-method").addEventListener("change", () => {
    setMethodOptions();
    refreshQuote();
  });
  setMethodOptions();

  const stopPolling = () => {
    if (state.pollTimer) clearInterval(state.pollTimer);
    state.pollTimer = null;
  };
  const checkPendingPayments = async (quiet = false) => {
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData?.session) return null;
    try {
      const { data, error } = await client.functions.invoke("obpay", { body: { check: true } });
      if (error) {
        if (!quiet) $("checkout-message").textContent = await errorText(error, "Payment verification is still pending.");
        return null;
      }
      const activated = Array.isArray(data?.activated) ? data.activated : [];
      const apiAccessActivated = Array.isArray(data?.apiAccessActivated) ? data.apiAccessActivated : [];
      if ((data?.added || 0) > 0 || activated.length > 0 || apiAccessActivated.length > 0) {
        const parts = [];
        if (data.added) parts.push(data.added + " credit(s) added");
        if (activated.length) parts.push(activated.join(", ") + " plan activated");
        if (apiAccessActivated.length) parts.push("Developer API access activated for " + apiAccessActivated.join(", ") + " days");
        $("checkout-message").textContent = parts.join(" · ") + ". Payment verified successfully.";
        await refreshAccountStatus();
        await refreshQuote();
        stopPolling();
      } else if (!quiet && data?.checked > 0) {
        $("checkout-message").textContent = "Payment request found. Waiting for provider confirmation; do not pay again.";
      }
      return data;
    } catch (error) {
      console.error("Payment verification check failed", error);
      if (!quiet) $("checkout-message").textContent = "Could not check payment status. Keep this page open and retry.";
      return null;
    }
  };
  const startPolling = () => {
    stopPolling();
    state.pollCount = 0;
    state.pollTimer = setInterval(async () => {
      state.pollCount++;
      const result = await checkPendingPayments(true);
      const fulfilled = (result?.added || 0) > 0 || (result?.activated || []).length > 0 || (result?.apiAccessActivated || []).length > 0;
      if (fulfilled || state.pollCount >= 36) {
        stopPolling();
        if (state.pollCount >= 36 && !fulfilled) {
          $("checkout-message").textContent =
            "Still waiting for payment confirmation. AuditFlow will credit or activate your account when ObPay confirms it. Do not pay again.";
        }
      }
    }, 8000);
  };

  $("checkout-form").addEventListener("submit", async event => {
    event.preventDefault();
    const message = $("checkout-message");
    const button = $("checkout-submit");
    const country = $("checkout-country").value;
    const method = $("checkout-method").value;
    const phone = $("checkout-phone").value.trim();
    if (!country) { message.textContent = "Choose your country."; return; }
    if (method === "momo" && !phone) { message.textContent = "Enter your mobile money number."; return; }
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData?.session) {
      location.href = "signup.html?next=" + encodeURIComponent("credits.html" + location.search);
      return;
    }
    button.disabled = true;
    try {
      const orderBody = {
        method, country, phone,
        ...(planMode
          ? { plan: purchase.plan, billing_cycle: purchase.cycle }
          : apiMode ? { developer_api_days: purchase.days }
          : { credits: state.credits })
      };
      const quoteRequest = planMode || apiMode
        ? { ...orderBody, quote: true }
        : { method, country, quote: true };
      const { data: quote, error: quoteError } = await client.functions.invoke("obpay", { body: quoteRequest });
      if (quoteError) {
        message.textContent = await errorText(quoteError, "Could not confirm the price.");
        return;
      }
      const price = Number(quote?.price);
      if (!Number.isFinite(price) || price <= 0) {
        message.textContent = quote?.error || "Price is not configured for this payment method.";
        return;
      }
      const total = price * (planMode || apiMode ? 1 : state.credits);
      const description = planMode
        ? purchase.plan.toUpperCase() + " " + purchase.cycle + " prepaid access"
        : apiMode ? "Developer API access for " + purchase.days + " days"
        : state.credits + " audit credit(s)";
      const renewalNote = planMode || apiMode ? " This is a one-time payment and does not auto-renew." : "";
      if (!confirm("Pay " + quote.currency + " " + total.toLocaleString() + " for " + description + "?" + renewalNote)) return;
      message.textContent = "Starting secure payment…";
      const { data, error } = await client.functions.invoke("obpay", { body: orderBody });
      if (error) {
        message.textContent = await errorText(error, "Payment could not start.");
        return;
      }
      if (data?.checkout_url) {
        message.textContent = "Opening secure checkout…";
        location.assign(data.checkout_url);
        return;
      }
      message.textContent = data?.message || "Approve the payment request on your phone. Do not pay again.";
      startPolling();
    } catch (error) {
      console.error("ObPay checkout failed", error);
      message.textContent = "Payment could not start. Check your connection and try again.";
    } finally {
      button.disabled = false;
    }
  });

  client.auth.onAuthStateChange(() => {
    refreshQuote();
    checkPendingPayments(true);
  });

  refreshQuote();
  refreshAccountStatus();
  checkPendingPayments(true).then(data => {
    if (data?.checked > 0 || params.get("payment") === "return") startPolling();
  });
})();
