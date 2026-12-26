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

  async function list(selectNewest = false) {
    if (!await signedIn()) return;
    const { data, error } = await client.from("audit_jobs").select("id,url")
      .not("preview", "is", null).order("created_at", { ascending: false }).limit(20);
    if (error || !data) return;
    const select = $("report-pick"), chosen = select.value;
    select.textContent = "";
    if (!data.length) { add(select, "option", "No completed audits yet").value = ""; return; }
    data.forEach(a => add(select, "option", a.url || "Untitled audit").value = a.id);
    if (!selectNewest && data.some(a => a.id === chosen)) select.value = chosen;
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
      const overall = Math.round(Math.max(0, Math.min(100, Number(data.overall) || 0)));
      const scoreWrap = add(out, "div", "");
      scoreWrap.className = "preview-score-overview code-score-overview";
      const ring = add(scoreWrap, "div", "");
      ring.className = "score-ring-display";
      ring.style.setProperty("--score", overall + "%");
      const ringInner = add(ring, "div", "");
      add(ringInner, "strong", overall);
      add(ringInner, "span", "/100");
      const scoreText = add(scoreWrap, "div", "");
      add(scoreText, "span", "CODEBASE PREVIEW").className = "eyebrow";
      add(scoreText, "h3", "Code health score");
      add(scoreText, "p", data.total + " finding types identified.");
      add(out, "h3", "Category scores");
      const categoryGrid = add(out, "div", "");
      categoryGrid.className = "score-category-grid";
      Object.entries(data.scores).forEach(([name, value]) => {
        const score = Math.round(Math.max(0, Math.min(100, Number(value) || 0)));
        const row = add(categoryGrid, "div", "");
        row.className = "score-category";
        const label = add(row, "div", "");
        add(label, "span", name);
        add(label, "strong", score);
        const track = add(row, "div", "");
        track.className = "score-category-track";
        const fill = add(track, "i", "");
        fill.style.width = score + "%";
      });
      add(out, "h3", "Top findings");
      data.top.forEach((finding, index) => {
        const card = add(out, "article", "");
        card.className = "preview-finding";
        add(card, "span", "TEASER FINDING " + (index + 1)).className = "eyebrow";
        add(card, "strong", finding.title);
        add(card, "span", finding.value || "");
      });
      add(out, "p", data.total + " finding types in total.");
      const locked = add(out, "div", "");
      locked.className = "locked-content-preview";
      locked.setAttribute("aria-label", "Additional findings and the AI roadmap are locked until report unlock");
      locked.innerHTML = '<div class="locked-preview-surface"><div class="locked-skeleton-row"><span></span><i></i></div><div class="locked-skeleton-row"><span></span><i></i></div><div class="locked-skeleton-row"><span></span><i></i></div></div><div class="locked-preview-overlay"><span class="lock-symbol">▣</span><strong>Full code findings and remediation roadmap</strong><small>Unlock below to view your complete report</small></div>';
      await list(true);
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

  // Card details are entered only on ObPay's secure checkout page.
  if (!$("buy-form")) $("report-open").closest(".card").insertAdjacentHTML("afterend", `
    <form class="card audit-card" id="buy-form" style="margin-top:18px">
      <h2>Buy Credits</h2>
      <div class="field"><label for="buy-credits">Pack</label><select id="buy-credits" style="width:100%;padding:10px"><option value="1">1 credit</option><option value="5">5 credits</option><option value="10">10 credits</option></select></div>
      <div class="field"><label for="buy-country">Your country</label><select id="buy-country" style="width:100%;padding:10px" required></select></div>
      <div class="field" id="buy-method-row" hidden><label for="buy-method">Pay with</label><select id="buy-method" style="width:100%;padding:10px"><option value="card">Card (USD)</option><option value="momo">Mobile money (local currency)</option></select></div>
      <div class="field" id="buy-phone-row" hidden><label for="buy-phone">Mobile money number</label><input id="buy-phone" type="tel" placeholder="0750 000000"></div>
      <button class="btn btn-primary btn-block" type="submit">Continue</button>
      <p id="buy-message" class="notice" role="status"></p>
    </form>`);

  const countries = { "": "Choose your country", UG: "Uganda", KE: "Kenya", TZ: "Tanzania",
    BI: "Burundi", RW: "Rwanda", NG: "Nigeria", GH: "Ghana", SN: "Senegal",
    ZM: "Zambia", SL: "Sierra Leone", CD: "DR Congo", CM: "Cameroon",
    OTHER: "Other country (card, USD)" };
  if (!$("buy-country").options.length) {
    Object.entries(countries).forEach(([code, name]) => add($("buy-country"), "option", name).value = code);
    $("buy-country").value = "UG";
  }
  $("buy-method").onchange = () => {
    $("buy-phone-row").hidden = $("buy-method").value !== "momo";
    $("buy-phone").required = $("buy-method").value === "momo";
  };
  const refreshCreditQuote = async () => {
    const method = $("buy-method").value;
    const country = $("buy-country").value;
    const count = Number($("buy-credits").value);
    const unit = $("credit-unit-price");
    const total = $("credit-pack-total");
    if (unit) unit.textContent = "Checking price…";
    if (total) total.textContent = "—";
    if (!country) return;
    const { data, error } = await client.functions.invoke("obpay", { body: { method, country, quote: true } });
    if (error || !data || !Number.isFinite(Number(data.price))) {
      if (unit) unit.textContent = "Price unavailable";
      if (total) total.textContent = "Unavailable";
      return;
    }
    if (unit) unit.textContent = data.currency + " " + Number(data.price).toLocaleString() + " / credit";
    if (total) total.textContent = data.currency + " " + (Number(data.price) * count).toLocaleString();
  };
  $("buy-country").onchange = () => {
    const listed = !["", "OTHER"].includes($("buy-country").value);
    $("buy-method-row").hidden = !listed;
    if (!listed) $("buy-method").value = "card";
    $("buy-method").onchange();
    refreshCreditQuote();
  };
  $("buy-credits").addEventListener("change", refreshCreditQuote);
  $("buy-method").addEventListener("change", refreshCreditQuote);
  $("buy-country").onchange();
  window.addEventListener("auditflow:pricing-opened", refreshCreditQuote);

  $("buy-form").onsubmit = async e => {
    e.preventDefault();
    const msg = $("buy-message"), button = e.currentTarget.querySelector("button");
    if (!await signedIn()) { msg.textContent = "Log in first."; return; }
    const method = $("buy-method").value, country = $("buy-country").value;
    const credits = Number($("buy-credits").value);
    if (!country) { msg.textContent = "Choose your country first."; return; }
    if (method === "momo" && !$("buy-phone").value.trim()) {
      msg.textContent = "Enter your mobile money number."; return;
    }
    button.disabled = true;
    try {
      const q = await client.functions.invoke("obpay", { body: { method, country, quote: true } });
      if (q.error || !q.data || !Number.isFinite(Number(q.data.price))) {
        msg.textContent = q.error ? await why(q.error, "Payments are unavailable.") : "Could not retrieve the payment price.";
        return;
      }
      const total = Number(q.data.price) * credits;
      if (!confirm("Pay " + q.data.currency + " " + total.toLocaleString() + " for " + credits + " credit(s)?")) {
        msg.textContent = ""; return;
      }
      msg.textContent = "Starting payment…";
      const { data, error } = await client.functions.invoke("obpay", {
        body: { method, country, credits, phone: $("buy-phone").value }
      });
      if (error) { msg.textContent = await why(error, "Payment could not start."); return; }
      if (data?.checkout_url) { location.assign(data.checkout_url); return; }
      msg.textContent = data?.message || "Payment started. Approve it on your phone, then refresh this page.";
    } catch (error) {
      console.error("Payment request failed", error);
      msg.textContent = "Payment could not start. Check your connection and try again.";
    } finally { button.disabled = false; }
  };

  // Credits are added only after the server verifies the ObPay transaction.
  signedIn().then(async session => {
    if (!session) return;
    try {
      const { data, error } = await client.functions.invoke("obpay", { body: { check: true } });
      if (!error && data?.added) {
        $("buy-message").textContent = data.added + " credit(s) added. Your balance has been refreshed.";
        window.dispatchEvent(new Event("auditflow:refresh"));
      }
    } catch (error) { console.error("Payment confirmation check failed", error); }
  });

  const observer = new MutationObserver(() => list());
  for (const id of ["recent-audits", "audit-result"]) {
    const node = $(id);
    if (node) observer.observe(node, { childList: true });
  }
  list();
})();