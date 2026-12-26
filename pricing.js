(() => {
  const $ = id => document.getElementById(id);
  const client = window.supabase?.createClient(
    "https://ectjbtxbydmpxciqsfvy.supabase.co",
    "sb_publishable_NmoeVzn-EFNxLzmZO4Xorg_QWzf2s8b"
  );
  if (!client) {
    $("checkout-message").textContent = "Payment service could not be loaded. Refresh and try again.";
    return;
  }

  const state = { credits: 1, price: null, currency: null };
  const errorText = async (error, fallback) => {
    try { return (await error?.context?.json?.())?.error || fallback; }
    catch { return fallback; }
  };

  const setCycle = cycle => {
    const yearly = cycle === "yearly";
    document.querySelectorAll("[data-cycle]").forEach(button => {
      const active = button.dataset.cycle === cycle;
      button.setAttribute("aria-pressed", String(active));
    });
    const prices = yearly
      ? { free: "$0", plus: "$205.20", pro: "$529.20", period: "/year" }
      : { free: "$0", plus: "$19", pro: "$49", period: "/month" };
    $("free-price").textContent = prices.free;
    $("plus-price").textContent = prices.plus;
    $("pro-price").textContent = prices.pro;
    ["free", "plus", "pro"].forEach(name => $(name + "-period").textContent = prices.period);
  };
  document.querySelectorAll("[data-cycle]").forEach(button =>
    button.addEventListener("click", () => setCycle(button.dataset.cycle)));
  setCycle("monthly");

  document.querySelectorAll("[data-credits]").forEach(button => {
    button.addEventListener("click", () => {
      state.credits = Number(button.dataset.credits);
      document.querySelectorAll("[data-credits]").forEach(item =>
        item.setAttribute("aria-pressed", String(item === button)));
      renderTotal();
    });
  });

  function renderTotal() {
    $("checkout-total").textContent = state.price === null
      ? "Unavailable"
      : state.currency + " " + (state.price * state.credits).toLocaleString();
  }

  const setMethodOptions = () => {
    const country = $("checkout-country").value;
    const method = $("checkout-method");
    const supportsMomo = ["UG","KE","TZ","BI","RW","NG","GH","SN","ZM","SL","CD","CM"].includes(country);
    const momoOption = method.querySelector('option[value="momo"]');
    momoOption.disabled = !supportsMomo;
    if (!supportsMomo && method.value === "momo") method.value = "card";
    $("checkout-phone-field").hidden = method.value !== "momo";
    $("checkout-phone").required = method.value === "momo";
  };

  const refreshQuote = async () => {
    state.price = null; state.currency = null;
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
      $("checkout-message").textContent = "Please log in before purchasing credits.";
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
      $("checkout-unit-price").textContent = state.currency + " " + state.price.toLocaleString();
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
      location.href = "signup.html?mode=login&next=pricing.html";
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
      const accepted = confirm("Pay " + quote.currency + " " + total.toLocaleString() +
        " for " + state.credits + " credit(s)?");
      if (!accepted) return;
      message.textContent = "Starting secure payment…";
      const { data, error } = await client.functions.invoke("obpay", {
        body: { method, country, credits: state.credits, phone }
      });
      if (error) { message.textContent = await errorText(error, "Payment could not start."); return; }
      if (data?.checkout_url) { location.assign(data.checkout_url); return; }
      message.textContent = data?.message || "Payment request sent. Follow the payment prompt to complete it.";
    } catch (error) {
      console.error("ObPay checkout failed", error);
      message.textContent = "Payment could not start. Check your connection and try again.";
    } finally {
      button.disabled = false;
    }
  });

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
      console.error("Payment confirmation check failed", error);
    }
  };

  client.auth.onAuthStateChange(() => {
    refreshQuote();
    checkPendingPayments();
  });
  refreshQuote();
  checkPendingPayments();
})();