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
      <div class="card-head"><span class="icon-box"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/></svg></span><div><span class="eyebrow">Codebase Audit</span><h2>Upload ZIP</h2></div></div>
      <div class="field">
        <span class="zip-field-label">Project ZIP, up to 10 MB</span>
        <label class="zip-upload-dropzone" id="code-dropzone" for="code-zip">
          <span class="zip-upload-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/></svg></span>
          <strong>Drop your project ZIP here</strong>
          <span>or choose a file from your device</span>
          <span class="zip-choose-button">Choose ZIP file</span>
          <span class="zip-file-name" id="code-file-name">No file selected</span>
          <input id="code-zip" class="zip-file-input" type="file" accept=".zip,application/zip" required>
        </label>
      </div>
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

  const zipInput = $("code-zip");
  const dropZone = $("code-dropzone");
  const fileName = $("code-file-name");
  const showSelectedZip = file => {
    if (!file) { fileName.textContent = "No file selected"; return; }
    fileName.textContent = file.name + " · " + Math.max(1, Math.round(file.size / 1024)) + " KB";
  };
  zipInput.addEventListener("change", () => showSelectedZip(zipInput.files?.[0]));
  ["dragenter", "dragover"].forEach(type => dropZone.addEventListener(type, event => {
    event.preventDefault();
    dropZone.classList.add("is-dragging");
  }));
  ["dragleave", "drop"].forEach(type => dropZone.addEventListener(type, event => {
    event.preventDefault();
    dropZone.classList.remove("is-dragging");
  }));
  dropZone.addEventListener("drop", event => {
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".zip")) {
      $("code-message").textContent = "Choose a ZIP archive.";
      return;
    }
    const transfer = new DataTransfer();
    transfer.items.add(file);
    zipInput.files = transfer.files;
    showSelectedZip(file);
    $("code-message").textContent = "";
  });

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

  // Keep payments on their own page; the original dashboard layout remains unchanged.
  document.addEventListener("click", event => {
    const trigger = event.target?.closest?.("#add-credits");
    if (!trigger) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    location.href = "credits.html";
  }, true);

  // Reconcile any pending ObPay transactions on return, then refresh the displayed credit balance.
  signedIn().then(async session => {
    if (!session) return;
    try {
      const { data, error } = await client.functions.invoke("obpay", { body: { check: true } });
      if (error || !data?.added) return;
      const { data: profile } = await client.from("profiles").select("credits").eq("id", session.user.id).maybeSingle();
      if (profile && $("credits")) $("credits").textContent = profile.credits + " Credits";
      const notice = $("credits-message");
      if (notice) notice.textContent = data.added + " credit(s) added. Your balance is updated.";
    } catch (error) {
      console.error("Payment confirmation check failed", error);
    }
  });

  const observer = new MutationObserver(() => list());
  for (const id of ["recent-audits", "audit-result"]) {
    const node = $(id);
    if (node) observer.observe(node, { childList: true });
  }
  list();
})();