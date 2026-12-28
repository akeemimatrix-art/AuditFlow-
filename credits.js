(() => {
  const $ = id => document.getElementById(id);
  const client = window.auditFlowSupabase || null;
  if (!client) {
    $("checkout-message").textContent = "Payment service could not be loaded. Refresh and try again.";
    return;
  }

  const state = { credits: 1, price: null, currency: null };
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
    $("checkout-total").textContent = state.price === null
      ? "Unavailable"
      : formatMoney(state.price * state.credits, state.currency);
  };

  document.querySelectorAll("[data-credits]").forEach(button => {
    button.addEventListener("click", () => {
      state.credits = Number(button.dataset.credits);
      document.querySelectorAll("[data-credits]").forEach(item =>
        item.setAttribute("aria-pressed", String(item === button)));
      renderTotal();
    });
  });

  const setMethodOptions = () => {
    const supported = markets.includes($("checkout-country").value);
    const momo = $("checkout-method").querySelector('option[value="momo"]');
    momo.disabled = !supported;
    momo.textContent = supported
      ? `Mobile money (${countryCurrencies[$("checkout-country").value]})`
      : "Mobile money (not available in this country)";
    if (!supported && $("checkout-method").value === "momo") $("checkout-method").value = "card";
    const mobile = $("checkout-method").value === "momo";
    $("checkout-phone-field").hidden = !mobile;
    $("checkout-phone").required = mobile;
  };

  const refreshQuote = async () => {
    state.price = null;
    state.currency = null;
    $("checkout-unit-price").textContent = "Checking price…";
    renderTotal();
    const country = $("checkout-country").value;
    const method = $("checkout-method").value;
    if (!country) {
      $("checkout-unit-price").textContent = "Choose country";
      return;
    }
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData?.session) {
      $("checkout-unit-price").textContent = "Log in to view price";
      $("checkout-message").textContent = "Log in before purchasing credits.";
      return;
    }
    try {
      const { data, error } = await client.functions.invoke("obpay", {
        body: { method, country, quote: true }
      });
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
      $("checkout-message").textContent = "";
      renderTotal();
    } catch (error) {
      console.error("ObPay quote failed", error);
      $("checkout-unit-price").textContent = "Unavailable";
      $("checkout-message").textContent = "Could not retrieve the current price. Try again.";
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

  const checkPendingPayments = async () => {
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData?.session) return;
    try {
      const { data, error } = await client.functions.invoke("obpay", { body: { check: true } });
      if (!error && data?.added) {
        $("checkout-message").textContent = data.added + " credit(s) added and verified.";
        refreshQuote();
      }
    } catch (error) {
      console.error("Payment verification check failed", error);
    }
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
      location.href = "login.html?next=credits.html";
      return;
    }
    button.disabled = true;
    try {
      const { data: quote, error: quoteError } = await client.functions.invoke("obpay", {
        body: { method, country, quote: true }
      });
      if (quoteError) {
        message.textContent = await errorText(quoteError, "Could not confirm the price.");
        return;
      }
      const price = Number(quote?.price);
      if (!Number.isFinite(price) || price <= 0) {
        message.textContent = quote?.error || "Price is not configured for this payment method.";
        return;
      }
      const total = price * state.credits;
      if (!confirm("Pay " + quote.currency + " " + total.toLocaleString() +
          " for " + state.credits + " credit(s)?")) return;
      message.textContent = "Starting secure payment…";
      const { data, error } = await client.functions.invoke("obpay", {
        body: { method, country, credits: state.credits, phone }
      });
      if (error) {
        message.textContent = await errorText(error, "Payment could not start.");
        return;
      }
      if (data?.checkout_url) { location.assign(data.checkout_url); return; }
      message.textContent = data?.message || "Payment request sent. Follow the payment prompt to complete it.";
    } catch (error) {
      console.error("ObPay checkout failed", error);
      message.textContent = "Payment could not start. Check your connection and try again.";
    } finally {
      button.disabled = false;
    }
  });

  client.auth.onAuthStateChange(() => {
    refreshQuote();
    checkPendingPayments();
  });
  refreshQuote();
  checkPendingPayments();
})();