// Codebase audit, full reports, and credit purchases.
// Runs beside app.js; it reuses app.js's Supabase client and does not modify app.js.
(() => {
  const $ = id => document.getElementById(id);
  const client = typeof db !== "undefined" && db ? db : window.supabase?.createClient(
    "https://ectjbtxbydmpxciqsfvy.supabase.co",
    "sb_publishable_NmoeVzn-EFNxLzmZO4Xorg_QWzf2s8b"
  );
  if (!client) return;

  if (!$("code-form")) $("audit-result")?.insertAdjacentHTML("afterend", `
    <form class="card audit-card" id="code-form" style="margin-top:18px">
      <div class="card-head"><span class="icon-box">&lt;/&gt;</span><div><span class="eyebrow">Codebase Audit</span><h2>Upload ZIP</h2></div></div>
      <div class="field"><label for="code-zip">Project ZIP, up to 10 MB</label><input id="code-zip" type="file" accept=".zip" required></div>
      <button class="btn btn-primary btn-block" type="submit">Audit Code</button>
      <p id="code-message" class="notice" role="status"></p><div id="code-result"></div>
    </form>
    <div class="card audit-card" style="margin-top:18px">
      <h2>Full Report</h2>
      <div class="field"><label for="report-pick">Choose an audit</label><select id="report-pick" style="width:100%;padding:10px"></select></div>
      <button class="btn btn-primary btn-block" id="report-open" type="button">Unlock report (1 credit)</button>
      <p id="report-message" class="notice" role="status"></p><div id="report-result"></div>
    </div>`);
  if (!$("code-form")) return;

  const add = (box, tag, value) => {
    const node = box.appendChild(document.createElement(tag));
    node.textContent = String(value ?? "");
    node.style.overflowWrap = "anywhere";
    return node;
  };
  const why = async (error, fallback) => {
    try { return (await error?.context?.json?.())?.error || fallback; }
    catch { return fallback; }
  };
  const signedIn = async () => {
    const { data, error } = await client.auth.getSession();
    return error ? null : data.session;
  };

  async function list() {
    if (!await signedIn()) return;
    const { data, error } = await client.from("audit_jobs").select("id,url")
      .not("preview", "is", null).order("created_at", { ascending: false }).limit(20);
    if (error || !data) return;
    const select = $("report-pick"), chosen = select.value;
    select.textContent = "";
    if (!data.length) { add(select, "option", "No completed audits yet").value = ""; return; }
    data.forEach(a => add(select, "option", a.url || "Untitled audit").value = a.id);
    if (data.some(a => a.id === chosen)) select.value = chosen;
  }

  $("code-form").onsubmit = async e => {
    e.preventDefault();
    const file = $("code-zip").files?.[0], msg = $("code-message"), out = $("code-result");
    const button = e.currentTarget.querySelector("button");
    out.textContent = "";
    if (!await signedIn()) { msg.textContent = "Log in first."; return; }
    if (!file) { msg.textContent = "Choose a ZIP file first."; return; }
    if (file.size > 10 * 1024 * 1024) { msg.textContent = "The ZIP must be under 10 MB."; return; }
    const body = new FormData();
    body.append("file", file);
    button.disabled = true;
    msg.textContent = "Scanning your code…";
    try {
      const { data, error } = await client.functions.invoke("audit-code", { body });
      if (error) { msg.textContent = await why(error, "The scan failed. Try again."); return; }
      if (!data || !data.scores || !Array.isArray(data.top)) {
        msg.textContent = "The scan returned an unexpected response."; return;
      }
      msg.textContent = "";
      add(out, "h3", "Score: " + data.overall + "/100");
      Object.entries(data.scores).forEach(([k, v]) => add(out, "p", k + ": " + v));
      data.top.forEach(f => add(out, "p", "• " + f.title + " (" + f.value + ")"));
      add(out, "p", data.total + " finding types in total.");
      await list();
    } catch (error) {
      console.error("Code audit failed", error);
      msg.textContent = "The scan failed. Check your connection and try again.";
    } finally { button.disabled = false; }
  };

  $("report-open").onclick = async () => {
    const id = $("report-pick").value, msg = $("report-message"), out = $("report-result");
    const button = $("report-open");
    out.textContent = "";
    if (!await signedIn()) { msg.textContent = "Log in first."; return; }
    if (!id) { msg.textContent = "Run an audit first."; return; }
    button.disabled = true;
    msg.textContent = "Getting your report…";
    try {
      const { data, error } = await client.functions.invoke("unlock-audit", { body: { job_id: id } });
      if (error) { msg.textContent = await why(error, "Couldn’t get the report."); return; }
      if (!data || typeof data.summary !== "string" || !Array.isArray(data.roadmap)) {
        msg.textContent = "The report returned an unexpected response."; return;
      }
      msg.textContent = "Report ready. Reload the dashboard to refresh your credit balance.";
      downloads(out, data);
      add(out, "p", data.summary);
      data.roadmap.forEach(r => {
        add(out, "h3", r.priority + ". " + r.title);
        add(out, "p", [r.why, r.fix].filter(Boolean).join(" "));
        add(out, "p", "Prompt: " + (r.prompt || "")).style.userSelect = "all";
      });
    } catch (error) {
      console.error("Report unlock failed", error);
      msg.textContent = "Couldn’t get the report. Check your connection and try again.";
    } finally { button.disabled = false; }
  };

  function downloads(box, data) {
    const title = $("report-pick").selectedOptions[0]?.textContent || "Audit";
    const md = ["# AuditFlow AI report", title, "", data.summary,
      ...data.roadmap.flatMap(r => ["", "## " + r.priority + ". " + r.title,
        [r.why, r.fix].filter(Boolean).join(" "), "", "**Prompt:** " + (r.prompt || "")])].join("\\n");
    const button = (label, run) => {
      const b = add(box, "button", label);
      b.type = "button"; b.className = "btn btn-primary btn-block";
      b.style.marginTop = "10px"; b.onclick = run;
    };
    button("Download Markdown", () => {
      const url = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url; a.download = "auditflow-report.md"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    });
    button("Save as PDF", () => {
      const w = window.open("", "_blank");
      if (!w) { $("report-message").textContent = "Allow pop-ups to save a PDF."; return; }
      const pre = add(w.document.body, "pre", md);
      pre.style.whiteSpace = "pre-wrap"; pre.style.fontFamily = "sans-serif";
      pre.style.overflowWrap = "anywhere";
      w.document.title = "AuditFlow report"; w.focus(); w.print();
    });
  }

  // Payment UI is deliberately contained in this added card; the existing dashboard stays unchanged.
  if (!$("buy-form")) $("report-open").closest(".card").insertAdjacentHTML("afterend", `
    <form class="card audit-card" id="buy-form" style="margin-top:18px">
      <div class="card-head"><span class="icon-box">$</span><div><span class="eyebrow">PAYMENTS</span><h2>Plans &amp; Buy Credits</h2></div></div>

      <section aria-label="Subscription plans" style="margin:0 0 20px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px">
          <h3>Subscription plans</h3>
          <div style="display:flex;gap:6px">
            <button class="btn btn-secondary" id="plan-monthly" type="button" aria-pressed="true">Monthly</button>
            <button class="btn btn-secondary" id="plan-yearly" type="button" aria-pressed="false">Yearly · save 10%</button>
          </div>
        </div>
        <div id="plan-price-list" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px"></div>
        <p class="field-help">Subscriptions are display-only for now; recurring billing is not yet connected.</p>
      </section>

      <div style="border-top:1px solid #e8e6ed;padding-top:18px">
        <h3 style="margin-bottom:12px">One-time credit purchase</h3>
        <div class="field"><label for="buy-credits">Credit pack</label><select id="buy-credits"><option value="1">1 credit</option><option value="5">5 credits</option><option value="10">10 credits</option></select></div>
        <div class="field"><label for="buy-country">Your country</label><select id="buy-country" required></select></div>
        <div class="field" id="buy-method-row" hidden><label for="buy-method">Payment method</label><select id="buy-method"><option value="card">Card (USD)</option><option value="momo">Mobile money (local currency)</option></select></div>
        <div class="field" id="buy-phone-row" hidden><label for="buy-phone">Mobile money number</label><input id="buy-phone" type="tel" placeholder="0750 000000"></div>
        <div class="preference-row"><span class="preference-label">Price per credit</span><strong id="credit-unit-price">Checking price…</strong></div>
        <div class="preference-row"><span class="preference-label">One-time total</span><strong id="credit-pack-total">—</strong></div>
        <button class="btn btn-primary btn-block" type="submit">Continue to secure checkout</button>
        <p id="buy-message" class="notice" role="status"></p>
      </div>
    </form>`);
  
  const countries = { "": "Choose your country", UG: "Uganda", KE: "Kenya", TZ: "Tanzania",
    BI: "Burundi", RW: "Rwanda", NG: "Nigeria", GH: "Ghana", SN: "Senegal",
    ZM: "Zambia", SL: "Sierra Leone", CD: "DR Congo", CM: "Cameroon",
    OTHER: "Other country (card, USD)" };
  if (!$("buy-country").options.length) {
    Object.entries(countries).forEach(([countryCode, countryName]) =>
      add($("buy-country"), "option", countryName).value = countryCode);
    $("buy-country").value = "UG";
  }

  const renderPlanPrices = cycle => {
    const annual = cycle === "annual";
    $("plan-monthly").setAttribute("aria-pressed", String(!annual));
    $("plan-yearly").setAttribute("aria-pressed", String(annual));
    $("plan-monthly").className = "btn " + (!annual ? "btn-primary" : "btn-secondary");
    $("plan-yearly").className = "btn " + (annual ? "btn-primary" : "btn-secondary");
    const plans = annual
      ? [
          { name: "Free", price: "$0", period: "/year", note: "Free forever" },
          { name: "Plus", price: "$205.20", period: "/year", note: "$17.10/month equivalent" },
          { name: "Pro", price: "$529.20", period: "/year", note: "$44.10/month equivalent" }
        ]
      : [
          { name: "Free", price: "$0", period: "/month", note: "Free forever" },
          { name: "Plus", price: "$19", period: "/month", note: "Billed monthly" },
          { name: "Pro", price: "$49", period: "/month", note: "Billed monthly" }
        ];
    $("plan-price-list").textContent = "";
    plans.forEach(plan => {
      const card = add($("plan-price-list"), "div", "");
      card.style.cssText = "border:1px solid #e8e6ed;border-radius:10px;padding:12px;background:#fff";
      const name = add(card, "strong", plan.name);
      name.style.cssText = "display:block;font-size:13px;color:#343044";
      const amount = add(card, "div", plan.price + plan.period);
      amount.style.cssText = "margin-top:5px;font-size:19px;font-weight:700;color:#171329";
      const note = add(card, "small", plan.note);
      note.style.cssText = "display:block;margin-top:3px;color:#6b6879;font-size:11px";
      if (annual && plan.name !== "Free") {
        const discount = add(card, "small", "10% annual discount");
        discount.style.cssText = "display:block;margin-top:5px;color:#237344;font-size:10px;font-weight:700";
      }
    });
  };
  $("plan-monthly").addEventListener("click", () => renderPlanPrices("monthly"));
  $("plan-yearly").addEventListener("click", () => renderPlanPrices("annual"));
  renderPlanPrices("monthly");

  $("buy-method").onchange = () => {
    const mobileMoney = $("buy-method").value === "momo";
    $("buy-phone-row").hidden = !mobileMoney;
    $("buy-phone").required = mobileMoney;
  };

  const refreshCreditQuote = async () => {
    const country = $("buy-country").value;
    const method = $("buy-method").value;
    const count = Number($("buy-credits").value);
    $("credit-unit-price").textContent = "Checking price…";
    $("credit-pack-total").textContent = "—";
    if (!country) {
      $("credit-unit-price").textContent = "Choose country";
      return;
    }
    try {
      const { data, error } = await client.functions.invoke("obpay", {
        body: { method, country, quote: true }
      });
      if (error || !data || !Number.isFinite(Number(data.price))) {
        $("credit-unit-price").textContent = "Price unavailable";
        $("credit-pack-total").textContent = "Unavailable";
        return;
      }
      $("credit-unit-price").textContent =
        data.currency + " " + Number(data.price).toLocaleString();
      $("credit-pack-total").textContent =
        data.currency + " " + (Number(data.price) * count).toLocaleString();
    } catch (error) {
      console.error("Could not refresh ObPay quote", error);
      $("credit-unit-price").textContent = "Price unavailable";
      $("credit-pack-total").textContent = "Unavailable";
    }
  };

  $("buy-country").addEventListener("change", () => {
    const supportsLocalMethod = !["", "OTHER"].includes($("buy-country").value);
    $("buy-method-row").hidden = !supportsLocalMethod;
    if (!supportsLocalMethod) $("buy-method").value = "card";
    $("buy-method").onchange();
    refreshCreditQuote();
  });
  $("buy-method").addEventListener("change", refreshCreditQuote);
  $("buy-credits").addEventListener("change", refreshCreditQuote);
  refreshCreditQuote();

  $("buy-form").onsubmit = async event => {
    event.preventDefault();
    const message = $("buy-message");
    const button = event.currentTarget.querySelector("button[type='submit']");
    if (!await signedIn()) { message.textContent = "Log in first."; return; }
    const country = $("buy-country").value;
    const method = $("buy-method").value;
    const credits = Number($("buy-credits").value);
    const phone = $("buy-phone").value.trim();
    if (!country) { message.textContent = "Choose your country first."; return; }
    if (method === "momo" && !phone) { message.textContent = "Enter your mobile money number."; return; }
    button.disabled = true;
    try {
      const quote = await client.functions.invoke("obpay", {
        body: { method, country, quote: true }
      });
      if (quote.error || !quote.data || !Number.isFinite(Number(quote.data.price))) {
        message.textContent = quote.error
          ? await why(quote.error, "Payments are unavailable.")
          : "Could not retrieve the payment price.";
        return;
      }
      const total = Number(quote.data.price) * credits;
      const accepted = confirm(
        "Pay " + quote.data.currency + " " + total.toLocaleString() +
        " for " + credits + " credit(s)?"
      );
      if (!accepted) { message.textContent = ""; return; }
      message.textContent = "Starting payment…";
      const { data, error } = await client.functions.invoke("obpay", {
        body: { method, country, credits, phone }
      });
      if (error) { message.textContent = await why(error, "Payment could not start."); return; }
      if (data?.checkout_url) { location.assign(data.checkout_url); return; }
      message.textContent = data?.message || "Payment started. Complete the prompt from your payment provider.";
    } catch (error) {
      console.error("Payment start failed", error);
      message.textContent = "Payment could not start. Check your connection and try again.";
    } finally {
      button.disabled = false;
    }
  };

  // The existing Add Credits button now takes users to this payment section.
  document.addEventListener("click", event => {
    const trigger = event.target?.closest?.("#add-credits");
    if (!trigger) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    $("buy-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
    $("buy-credits")?.focus({ preventScroll: true });
  }, true);

  // Credits are added only after the server verifies the ObPay transaction.
  signedIn().then(async session => {
    if (!session) return;
    try {
      const { data, error } = await client.functions.invoke("obpay", { body: { check: true } });
      if (!error && data?.added) $("buy-message").textContent =
        data.added + " credit(s) added. Reload to see your updated balance.";
    } catch (error) { console.error("Payment confirmation check failed", error); }
  });

  const observer = new MutationObserver(() => list());
  for (const id of ["recent-audits", "audit-result"]) {
    const node = $(id);
    if (node) observer.observe(node, { childList: true });
  }
  list();
})();