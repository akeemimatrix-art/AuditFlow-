// Codebase audit, complete reports and credit navigation.
// Uses the authenticated Supabase client created by app.js.
(() => {
  const $ = id => document.getElementById(id);
  const client = window.auditFlowSupabase || (typeof db !== "undefined" ? db : null);
  const slot = $("codebase-slot") || $("audit-result");
  if (!slot) return;
  if (!$("code-form")) slot.insertAdjacentHTML("beforeend", `
    <form class="card audit-card code-audit-card upload-card" id="code-form">
      <div class="card-head">
        <span class="icon-box" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/></svg></span>
        <div class="card-heading-copy"><span class="card-label">Codebase audit</span><h2>Upload a project</h2></div>
      </div>
      <p class="card-desc">Project ZIP or one source file · Free plan: 2 MB</p>
      <div class="field code-upload-field">
        <div class="zip-upload-dropzone" id="code-upload-dropzone">
          <span class="zip-upload-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4 16.5v2A1.5 1.5 0 0 0 5.5 20h13A1.5 1.5 0 0 0 20 18.5v-2"/></svg>
          </span>
          <strong id="code-upload-title">Choose a project ZIP or source file</strong>
          <span class="zip-upload-hint" id="code-upload-hint">Select a ZIP archive or one supported source file below.</span>
          <label class="zip-native-file-label" for="code-zip">Choose a file</label>
          <input id="code-zip" class="code-zip-input" type="file" accept=".zip,application/zip,application/x-zip-compressed,.js,.jsx,.ts,.tsx,.mjs,.cjs,.py,.php,.rb,.go,.java,.kt,.swift,.dart,.cs,.rs,.sql,.html,.css,.scss,.vue,.svelte,.json,.yaml,.yml,.toml,.txt,text/plain" aria-label="Choose one project ZIP or source file" aria-describedby="code-upload-hint code-upload-plan code-upload-filename" required>
          <span class="zip-file-name" id="code-upload-filename" aria-live="polite">No file selected</span>
          <span class="zip-upload-plan" id="code-upload-plan">Free plan · Up to 2 MB</span>
        </div>
      </div>
      <button class="btn btn-primary btn-block" id="code-submit" type="submit">Audit codebase</button>
      <p id="code-message" class="notice" role="status" aria-live="polite"></p>
      <div id="code-result" class="code-result"></div>
    </form>
    <section class="card audit-card repair-zip-card look-panel" id="template-section" aria-labelledby="repair-title">
      <div class="card-head">
        <span class="icon-box" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 7h16M7 4h10M6 7l1 14h10l1-14M9 11v6m6-6v6"/></svg></span>
        <div class="card-heading-copy"><span class="card-label template-section-label">NON-AI TOOL · 1 CREDIT</span><h2 id="repair-title">Fix &amp; Restyle</h2></div>
      </div>
      <p class="card-desc">Applies a selected visual theme to supported plain HTML/CSS pages without using AI. A successfully built ZIP costs 1 credit.</p>
      <div class="repair-project-picker">
        <div class="repair-project-picker-copy">
          <strong>Project ZIP</strong>
          <span id="repair-project-file-name" class="repair-project-file-name" role="status" aria-live="polite">No ZIP selected yet. Choose one here or in the Project step.</span>
        </div>
        <button class="btn btn-secondary" id="repair-choose-project-zip" type="button">Choose project ZIP</button>
      </div>
      <p class="repair-action-note"><strong>Non-AI:</strong> this uses predefined HTML/CSS transformations. It still costs 1 credit after the ZIP is built successfully.</p>
      <div class="field">
        <label for="look">Choose a look</label>
        <select id="look" class="look-select">
          <option value="ember" selected>Purple &amp; Ember</option>
          <option value="light">Clean Light</option>
          <option value="dark">Sleek Dark</option>
          <option value="apple">Apple-style</option>
        </select>
      </div>
      <div id="look-preview" class="preview-card">
        <span class="preview-label" id="sample-headings">Sample headings</span>
        <b class="preview-heading">Sample heading</b>
        <p class="preview-body">This is how text looks.</p>
        <span class="preview-button" data-template-preview-button>Button</span>
      </div>
      <button class="btn btn-primary btn-block" id="repair" type="button" disabled>Restyle &amp; download ZIP · included build or 1 credit</button>
      <p id="repair-message" class="notice" role="status" aria-live="polite"></p>
    </section>
    <section class="card audit-card ai-credit-tools-card" id="ai-credit-tools" aria-labelledby="ai-credit-tools-title">
      <div class="card-head">
        <span class="icon-box" aria-hidden="true">AI</span>
        <div class="card-heading-copy">
          <span class="card-label">AUTO-FIX BUILDS · INCLUDED ALLOWANCE + CREDITS</span>
          <h2 id="ai-credit-tools-title">AI-powered services</h2>
        </div>
      </div>
      <p class="card-desc">Plus includes 3 successful auto-fix ZIP builds per calendar month; Pro includes 15. After the included allowance, each successful auto-fix ZIP build uses 1 prepaid credit. Free has no included monthly builds but can use prepaid credits. Security Fix Suggestions remain a separate 1-credit advice service. Failed or unsupported repairs are not charged.</p><p id="repair-plan-usage" class="key-note">Loading your monthly repair allowance…</p>
      <div class="ai-credit-tool-list">
        <div id="ai-accessibility-tool-slot"></div>
        <div id="ai-security-tool-slot"></div>
      </div>
    </section>
    <section class="card audit-card report-picker-card findings-card" aria-labelledby="full-report-title">
      <div class="card-head card-top">
        <div class="icon-circle small" aria-hidden="true">📄</div>
        <div>
          <p class="label">Your findings</p>
          <h3 id="full-report-title">Full report · 1 credit</h3>
        </div>
      </div>
      <p class="card-desc">The quick scan preview is included. Unlocking the full detailed report uses 1 credit; AI assistance is used when the model service is available.</p>
      <div class="empty-box" id="report-empty-state">
        <p class="empty-title" id="report-empty-title">No reports yet</p>
        <p class="empty-text" id="report-empty-text">Run your first audit to see insights and a prioritized fix plan.</p>
      </div>
      <label class="visually-hidden" for="report-pick">Choose an audit</label>
      <select id="report-pick" class="select" required disabled>
        <option value="">No completed audits yet</option>
      </select>
      <button class="btn btn-primary full" id="report-open" type="button" disabled>Unlock full report · 1 credit</button>
      <button class="btn btn-ghost full" id="report-delete" type="button" disabled>Delete selected audit</button>
      <p id="report-message" class="notice" role="status" aria-live="polite"></p>
      <div id="report-result" class="full-report-result"></div>
    </section>`);
  if (!$("code-form")) return;

  const findingsSlot = $("findings-slot");
  if (findingsSlot) {
    const reportCard = slot.querySelector(".report-picker-card");
    if (reportCard) findingsSlot.append(reportCard);
  }

  const templatesStudioPage = location.pathname.toLowerCase().endsWith("/templates.html");
  const dashboardCodePage = location.pathname.toLowerCase().endsWith("/portal.html");
  if (!templatesStudioPage && !dashboardCodePage) {
    $("template-section")?.remove();
    $("ai-credit-tools")?.remove();
  } else if (dashboardCodePage) {
    // Keep the AI code-repair ZIP action beside the main dashboard code upload.
    // The visual restyling tool remains in Templates Studio.
    $("template-section")?.remove();
    const repairTitle = $("ai-credit-tools-title");
    if (repairTitle) repairTitle.textContent = "Fix code & download ZIP";
    const repairDescription = $("ai-credit-tools")?.querySelector(".card-desc");
    if (repairDescription) repairDescription.textContent =
      "Upload a project ZIP in Codebase Audit, then run AI code repair to apply up to five supported JavaScript/TypeScript security fixes. AuditFlow returns a separate repaired ZIP with AUDITFLOW_CODE_REPAIR.md; your original upload is unchanged. Included monthly builds are used first, then 1 prepaid credit. Unsupported or unsafe repairs are not charged. Review the changelog and run your own tests before publishing.";
  }

  const zipInput = $("code-zip");
  const signedIn = async () => {
    if (!client?.auth) return null;
    try {
      const { data, error } = await client.auth.getSession();
      return error ? null : data.session;
    } catch (error) {
      console.warn("Could not read AuditFlow sign-in state", error);
      return null;
    }
  };

  let activePlan = "free";
  let uploadLimitMb = 2;
  const allowedSourceFile = name =>
    /\.(js|jsx|ts|tsx|mjs|cjs|py|php|rb|go|java|kt|swift|dart|cs|rs|sql|html|css|scss|vue|svelte|json|ya?ml|toml)$/i.test(name)
    || /^requirements\.txt$/i.test(name);
  const isZipFile = file => /\.zip$/i.test(file?.name || "");
  const refreshRepairProjectPicker = () => {
    const file = zipInput?.files?.[0] || null;
    const status = $("repair-project-file-name");
    const choose = $("repair-choose-project-zip");
    const restyle = $("repair");
    const aiRepair = $("ai-repair");
    const codeRepair = $("ai-code-repair");
    const suggest = $("suggest");
    if (!file) {
      if (status) status.textContent = "No ZIP selected yet. Choose one here or in the Project step.";
      if (choose) choose.textContent = "Choose project ZIP";
      if (restyle) restyle.disabled = true;
      if (aiRepair) aiRepair.disabled = true;
      if (codeRepair) codeRepair.disabled = true;
      if (suggest) suggest.disabled = true;
      return;
    }

    const zip = isZipFile(file);
    const sizeMb = (file.size / 1048576).toFixed(2);
    const withinPlanLimit = file.size <= uploadLimitMb * 1024 * 1024;
    let label = file.name + " · " + sizeMb + " MB";
    if (!zip) label += " · A ZIP is required for repair.";
    else if (!withinPlanLimit) label += " · " + activePlan.toUpperCase() + " plan limit: " + uploadLimitMb + " MB.";
    if (status) status.textContent = label;
    if (choose) choose.textContent = "Change project ZIP";
    if (restyle) restyle.disabled = !zip;
    if (aiRepair) aiRepair.disabled = !zip || !withinPlanLimit;
    if (codeRepair) codeRepair.disabled = !zip || !withinPlanLimit;
    if (suggest) suggest.disabled = !zip || !withinPlanLimit;
  };
  const updateUploadLabel = () => {
    const planNote = $("code-upload-plan");
    if (planNote) planNote.textContent = `${activePlan.toUpperCase()} plan · Up to ${uploadLimitMb} MB`;
  };

  async function refreshRepairPlanUsage() {
    const note = $("repair-plan-usage");
    if (!note || !client?.rpc) return;
    try {
      const { data: userResult } = await client.auth.getUser();
      if (!userResult?.user) {
        note.textContent = "Sign in to view your monthly auto-fix allowance. Prepaid credits remain available.";
        return;
      }
      const { data, error } = await client.rpc("get_my_repair_plan_usage");
      if (error || !data) {
        note.textContent = "Your repair allowance is checked securely when a repair is submitted.";
        return;
      }
      const plan = String(data.plan || "free").toUpperCase();
      const quota = Math.max(0, Number(data.quota || 0));
      const remaining = Math.max(0, Number(data.remaining || 0));
      if (data.active && quota > 0) {
        note.textContent = plan + " plan · " + remaining + " of " + quota +
          " included auto-fix ZIP builds remaining this month. After that, each successful build uses 1 prepaid credit.";
      } else {
        note.textContent = "No included monthly auto-fix ZIP builds on the Free plan. You can still use prepaid credits; each successful build uses 1 credit.";
      }
    } catch (error) {
      console.warn("Could not refresh repair allowance:", error);
      note.textContent = "Your repair allowance is checked securely when a repair is submitted.";
    }
  }
  const updateUploadDisplay = (file = zipInput.files?.[0]) => {
    const zone = $("code-upload-dropzone");
    const title = $("code-upload-title");
    const hint = $("code-upload-hint");
    const filename = $("code-upload-filename");
    const choose = zone?.querySelector(".zip-choose-button");
    const hasFile = Boolean(file);
    if (title) title.textContent = hasFile ? "File ready to audit" : "Choose a project file";
    if (hint) hint.textContent = hasFile
      ? `${isZipFile(file) ? "ZIP archive" : "Source file"} selected · Tap to change`
      : "Tap to browse or drag a file here";
    if (filename) filename.textContent = hasFile
      ? `${file.name} · ${(file.size / 1048576).toFixed(2)} MB`
      : "No file selected";
    if (choose) choose.textContent = hasFile ? "Change file" : "Browse files";
    zone?.classList.toggle("has-file", hasFile);
  };
  async function refreshUploadPlan() {
    if (!client?.auth) {
      activePlan = "free";
      uploadLimitMb = 2;
      updateUploadLabel();
      refreshRepairProjectPicker();
      refreshRepairPlanUsage();
      return;
    }
    const { data: userResult } = await client.auth.getUser();
    const user = userResult?.user;
    let plan = "free";
    if (user) {
      const { data: profile } = await client.from("profiles")
        .select("plan,plan_until").eq("id", user.id).maybeSingle();
      const candidate = String(profile?.plan || "free").toLowerCase();
      const expiry = profile?.plan_until ? Date.parse(profile.plan_until) : null;
      const active = !profile?.plan_until || (Number.isFinite(expiry) && expiry > Date.now());
      if (active && (candidate === "plus" || candidate === "pro")) plan = candidate;
    }
    activePlan = plan;
    uploadLimitMb = plan === "pro" ? 50 : plan === "plus" ? 15 : 2;
    updateUploadLabel();
    refreshRepairProjectPicker();
    refreshRepairPlanUsage();
  }
  const validateFile = file => {
    if (!file) return { ok: false, message: "Choose a ZIP or one source file first." };
    const zip = isZipFile(file);
    if (!zip && !allowedSourceFile(file.name)) {
      return { ok: false, message: "Choose a ZIP or one source file such as JS, TS, Python, HTML, CSS, JSON or requirements.txt." };
    }
    if (file.size > uploadLimitMb * 1024 * 1024) {
      return { ok: false, message: `Your ${activePlan.toUpperCase()} plan allows uploads up to ${uploadLimitMb} MB.` };
    }
    return { ok: true, zip };
  };
  zipInput.accept = ".zip,application/zip,application/x-zip-compressed,.js,.jsx,.ts,.tsx,.mjs,.cjs,.py,.php,.rb,.go,.java,.kt,.swift,.dart,.cs,.rs,.sql,.html,.css,.scss,.vue,.svelte,.json,.yaml,.yml,.toml,.txt,text/plain";
  updateUploadLabel();
  refreshUploadPlan();
  client?.auth?.onAuthStateChange?.(() => { refreshUploadPlan(); });

  const uploadZone = $("code-upload-dropzone");
  $("repair").disabled = true;
  updateUploadDisplay();
  refreshRepairProjectPicker();
  $("repair-choose-project-zip")?.addEventListener("click", () => {
    // Open the same file input used by the Project step; no duplicate upload state.
    zipInput?.click();
  });
  // The entire upload panel is a native label for the file input.
  // The browser opens its file picker directly from the user's tap or click.

  zipInput.addEventListener("change", () => {
    const file = zipInput.files?.[0];
    if (!file) {
      updateUploadDisplay(null);
      $("repair").disabled = true;
      refreshRepairProjectPicker();
      updateMessage("repair-message", "");
      updateMessage("ai-repair-message", "");
      return;
    }
    const validation = validateFile(file);
    if (!validation.ok) {
      zipInput.value = "";
      updateUploadDisplay(null);
      $("repair").disabled = true;
      refreshRepairProjectPicker();
      updateMessage("code-message", validation.message, "error");
      return;
    }
    updateUploadDisplay(file);
    const repairable = validation.zip;
    if ($("repair")) $("repair").disabled = !repairable;
    refreshRepairProjectPicker();
    updateMessage("repair-message", "");
    updateMessage("ai-repair-message", "");
    const kind = validation.zip ? "ZIP" : "source file";
    updateMessage("code-message", `✓ Selected ${kind}: ${file.name} (${(file.size / 1048576).toFixed(2)} MB)`, "success");
  });

  if (uploadZone) {
    ["dragenter", "dragover"].forEach(type => uploadZone.addEventListener(type, event => {
      event.preventDefault();
      event.stopPropagation();
      uploadZone.classList.add("is-dragging");
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    }));
    ["dragleave", "dragend"].forEach(type => uploadZone.addEventListener(type, event => {
      event.preventDefault();
      if (type === "dragend" || !uploadZone.contains(event.relatedTarget)) {
        uploadZone.classList.remove("is-dragging");
      }
    }));
    uploadZone.addEventListener("drop", event => {
      event.preventDefault();
      event.stopPropagation();
      uploadZone.classList.remove("is-dragging");
      const dropped = Array.from(event.dataTransfer?.files || []);
      if (dropped.length !== 1) {
        updateMessage("code-message", "Choose one ZIP archive or one source file at a time.", "error");
        return;
      }
      try {
        const transfer = new DataTransfer();
        transfer.items.add(dropped[0]);
        zipInput.files = transfer.files;
        zipInput.dispatchEvent(new Event("change", { bubbles: true }));
      } catch (error) {
        console.warn("Could not attach the dropped file; use Browse files instead.", error);
        updateMessage("code-message", "Please tap Browse files to select your project.", "info");
      }
    });
  }

  const add = (box, tag, value, className) => {
    const node = box.appendChild(document.createElement(tag));
    node.textContent = String(value ?? "");
    node.style.overflowWrap = "anywhere";
    if (className) node.className = className;
    return node;
  };
  const errorMessage = async (error, fallback) => {
    try { return (await error?.context?.json?.())?.error || fallback; }
    catch { return fallback; }
  };

  const updateMessage = (id, text, kind = "info") => {
    const node = $(id);
    if (!node) return;
    node.textContent = text || "";
    node.className = text ? `notice notice-${kind}` : "notice";
  };
  const severityTone = severity => {
    const key = String(severity || "").toLowerCase();
    if (key === "high" || key === "critical") return "finding-severity finding-severity-high";
    if (key === "medium") return "finding-severity finding-severity-medium";
    if (key === "low") return "finding-severity finding-severity-low";
    return "finding-severity";
  };
  const safeEvidence = finding => Array.isArray(finding?.evidence)
    ? finding.evidence.filter(item => typeof item === "string" && item.trim()).slice(0, 5)
    : [];

  async function list(preferNewest = false) {
    const select = $("report-pick");
    if (!select) return;

    const showEmptyState = (title, message, optionText) => {
      const empty = $("report-empty-state");
      if (empty) empty.hidden = false;
      if ($("report-empty-title")) $("report-empty-title").textContent = title;
      if ($("report-empty-text")) $("report-empty-text").textContent = message;
      select.replaceChildren(new Option(optionText, ""));
      select.disabled = true;
      if ($("report-open")) $("report-open").disabled = true;
      if ($("report-delete")) $("report-delete").disabled = true;
    };
    const session = await signedIn();
    if (!session) {
      showEmptyState(
        "Sign in to view reports",
        "Log in and run an audit to see your findings and prioritized fix plans here.",
        "Log in to view your audits"
      );
      return;
    }

    const { data, error } = await client.from("audit_jobs")
      .select("id,url,created_at,status")
      .not("preview", "is", null)
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) {
      showEmptyState(
        "Reports couldn't be loaded",
        "Refresh the page to try loading your saved audits again.",
        "Could not load audits"
      );
      updateMessage("report-message", "Could not load your saved audits. Refresh and try again.", "error");
      return;
    }

    const rows = data || [];
    const selected = preferNewest ? "" : select.value;
    select.replaceChildren();
    if (!rows.length) {
      showEmptyState(
        "No reports yet",
        "Run your first audit to see insights and a prioritized fix plan.",
        "No completed audits yet"
      );
      return;
    }

    rows.forEach(audit => {
      const label = audit.url?.startsWith("zip:")
        ? audit.url.replace(/^zip:/, "ZIP · ")
        : audit.url?.startsWith("file:")
          ? audit.url.replace(/^file:/, "File · ")
          : (audit.url || "Website audit");
      select.add(new Option(label, audit.id));
    });
    if (selected && rows.some(audit => audit.id === selected)) select.value = selected;
    else select.value = rows[0].id;

    if ($("report-empty-state")) $("report-empty-state").hidden = true;
    select.disabled = false;
    if ($("report-open")) $("report-open").disabled = false;
    if ($("report-delete")) $("report-delete").disabled = false;
  }

  const renderCodePreview = data => {
    const out = $("code-result");
    out.replaceChildren();
    const summary = add(out, "section", "", "code-preview-summary");
    add(summary, "p", "Codebase score", "eyebrow");
    add(summary, "strong", `${Number(data.overall) || 0}/100`, "code-preview-score");
    const scores = data.scores && typeof data.scores === "object" ? Object.entries(data.scores) : [];
    if (scores.length) {
      const grid = add(out, "div", "", "code-score-grid");
      scores.forEach(([name, score]) => {
        const item = add(grid, "div", "", "code-score-item");
        add(item, "span", name);
        add(item, "strong", `${score}/100`);
      });
    }
    const top = Array.isArray(data.top) ? data.top : [];
    if (top.length) {
      add(out, "h3", "Priority findings", "code-preview-heading");
      const list = add(out, "ul", "", "code-preview-list");
      top.forEach(finding => {
        const item = add(list, "li", "");
        add(item, "strong", finding.title || "Finding");
        if (finding.value) add(item, "span", finding.value);
      });
    }
    const alreadyUnlocked = data.unlocked === true;
    add(out, "p", alreadyUnlocked
      ? `${Number(data.total) || 0} finding types detected. The full report for this exact project scan is already unlocked.`
      : `${Number(data.total) || 0} finding types detected. Unlock the full report to see evidence and remediation.`,
      "code-preview-footnote");
    if (data.job_id) {
      const buttonLabel = alreadyUnlocked ? "View saved full report · no charge" : "Unlock full report · 1 credit";
      const unlockButton = add(out, "button", buttonLabel, "btn btn-primary btn-block code-preview-unlock");
      unlockButton.type = "button";
      unlockButton.addEventListener("click", async () => {
        if (!await signedIn()) {
          updateMessage("code-message", "Log in before unlocking this report.", "error");
          return;
        }
        unlockButton.disabled = true;
        unlockButton.textContent = "Generating full report…";
        updateMessage("code-message", alreadyUnlocked
          ? "Loading the full report that was already unlocked for this exact project scan."
          : "Unlocking the saved codebase audit. One credit is reserved and returned automatically if saving fails.");
        try {
          const { data: report, error } = await client.functions.invoke("unlock-audit", { body: { job_id: data.job_id } });
          if (error) {
            updateMessage("code-message", await errorMessage(error, "Could not generate this report. Please retry."), "error");
            return;
          }
          if (!report || typeof report.summary !== "string" || !Array.isArray(report.roadmap)) {
            updateMessage("code-message", report?.error || "The report response was incomplete. Please retry.", "error");
            return;
          }
          renderFullReport(report, out);
          downloads(out, report, data.url || "Codebase audit");
          updateMessage("code-message",
            report.report_mode === "evidence-based"
              ? "Full report ready. It was built from the saved audit evidence."
              : "Full report generated successfully.",
            "success"
          );
          const { data: userResult } = await client.auth.getUser();
          if (userResult?.user) {
            const { data: profile } = await client.from("profiles").select("credits").eq("id", userResult.user.id).maybeSingle();
            if (profile) window.updateAuditFlowCredits?.(profile.credits);
          }
          await list(true);
        } catch (error) {
          console.error("Direct codebase report unlock failed", error);
          updateMessage("code-message", error?.message || "Could not generate this report. Please retry.", "error");
        } finally {
          if (unlockButton.isConnected) {
            unlockButton.disabled = false;
            unlockButton.textContent = buttonLabel;
          }
        }
      });
    } else {
      add(out, "p", "The scan did not return a saved report ID. Please run the audit again.", "notice notice-error");
    }
  };

  const renderFullReport = (data, target = $("report-result")) => {
    const out = target;
    out.replaceChildren();
    const summary = add(out, "section", "", "full-report-summary");
    add(summary, "h3", "Executive summary", "report-section-heading");
    add(summary, "p", data.summary || "No executive summary was returned.");

    if (data.scores && typeof data.scores === "object") {
      const scoreGrid = add(out, "div", "", "full-report-score-grid");
      Object.entries(data.scores).forEach(([name, score]) => {
        const item = add(scoreGrid, "div", "", "full-report-score-item");
        add(item, "span", name);
        add(item, "strong", `${score}/100`);
      });
    }

    const roadmap = Array.isArray(data.roadmap) ? data.roadmap : [];
    if (roadmap.length) {
      add(out, "h3", "Priority roadmap", "report-section-heading");
      const roadmapList = add(out, "div", "", "report-roadmap-list");
      roadmap.forEach(item => {
        const card = add(roadmapList, "article", "", "report-roadmap-card");
        add(card, "span", `Priority ${item.priority ?? "—"}`, "report-priority");
        add(card, "h4", item.title || "Recommended improvement");
        if (item.why) add(card, "p", item.why);
        if (item.fix) add(card, "p", item.fix);
        if (item.prompt) {
          add(card, "p", "IDE prompt", "report-prompt-label");
          add(card, "pre", item.prompt, "report-prompt-code");
        }
      });
    }

    const findings = Array.isArray(data.findings) ? data.findings : [];
    add(out, "h3", `All findings · ${findings.length}`, "report-section-heading");
    if (!findings.length) {
      add(out, "p", "No detailed findings were returned for this audit.", "report-empty");
    } else {
      const findingList = add(out, "div", "", "report-findings-list");
      findings.forEach((finding, index) => {
        const card = add(findingList, "article", "", "report-finding-card");
        const top = add(card, "div", "", "report-finding-top");
        const heading = add(top, "h4", `${index + 1}. ${finding.title || "Finding"}`);
        heading.style.minWidth = "0";
        add(top, "span", finding.severity || "Unrated", severityTone(finding.severity));
        const detectionLabel = finding.detection === "heuristic"
          ? "Heuristic · review recommended"
          : finding.detection === "deterministic"
            ? "Deterministic check"
            : "";
        const meta = [
          finding.rule_id,
          finding.pack || finding.category,
          detectionLabel,
          finding.occurrences ? `${finding.occurrences} occurrence(s)` : ""
        ].filter(Boolean).join(" · ");
        if (meta) add(card, "p", meta, "report-finding-meta");
        if (finding.why) add(card, "p", finding.why, "report-finding-why");
        if (finding.remediation) {
          add(card, "p", "Suggested remediation", "report-prompt-label");
          add(card, "p", finding.remediation, "report-finding-why");
          if (finding.auto_fix_allowed === false) {
            add(card, "p", "This finding is guidance only; AuditFlow did not modify this code automatically.", "report-finding-meta");
          }
        }
        const evidence = safeEvidence(finding);
        if (evidence.length) {
          const evidenceBox = add(card, "details", "", "report-evidence");
          add(evidenceBox, "summary", `Evidence · ${evidence.length}`);
          const evidenceList = add(evidenceBox, "ul", "");
          evidence.forEach(line => add(evidenceList, "li", line));
        }
      });
    }
    out.dataset.reportReady = "true";
  };

  // Handle both an explicit button tap and keyboard/form submission. The click
  // path is intentional: it starts the scan directly instead of relying only on
  // the browser's form-submit/constraint-validation path.
  let codeAuditInFlight = false;
  async function runCodebaseAudit(event) {
    event?.preventDefault();
    if (codeAuditInFlight) return;
    codeAuditInFlight = true;

    const file = zipInput.files?.[0] || null;
    const button = $("code-submit");
    const form = $("code-form");

    try {
      $("code-result")?.replaceChildren();
      updateMessage("code-message", "Preparing your codebase scan…");

      if (!file) {
        updateMessage("code-message", "Choose a ZIP archive or one supported source file before starting the audit.", "error");
        zipInput?.focus();
        return;
      }
      if (!client?.functions) {
        updateMessage("code-message", "The audit service is not connected on this page. Refresh once; if it persists, contact support.", "error");
        return;
      }

      const validation = validateFile(file);
      if (!validation.ok) {
        updateMessage("code-message", validation.message, "error");
        return;
      }

      if (button) {
        button.disabled = true;
        button.textContent = "Checking sign-in…";
      }

      const session = await signedIn();
      if (!session) {
        updateMessage("code-message", "Your session is missing or expired. Log in again, then return to Codebase audit.", "error");
        return;
      }

      const body = new FormData();
      body.append("file", file, file.name);
      if (button) button.textContent = "Scanning…";
      if (form) form.setAttribute("aria-busy", "true");
      updateMessage("code-message", "Uploading and scanning your project files. Keep this page open…");

      const { data, error } = await client.functions.invoke("audit-code", { body });
      if (error) {
        const message = await errorMessage(error, "The codebase scan failed. Please try again.");
        const expired = /log in first|invalid jwt|unauthorized|401/i.test(message);
        updateMessage(
          "code-message",
          expired ? "Your sign-in expired. Log in again, then retry the upload." : message,
          "error"
        );
        return;
      }
      if (data?.error) {
        updateMessage("code-message", data.error, "error");
        return;
      }
      if ((data?.status === "queued" || data?.status === "running") && data?.job_id) {
        updateMessage("code-message", "Your project is safely uploaded. The background worker is scanning it now; you can leave this page open while the saved preview is prepared.", "info");
        const startedAt = Date.now();
        let finished = false;
        while (!finished && Date.now() - startedAt < 360000) {
          await new Promise(resolve => window.setTimeout(resolve, 2500));
          const { data: jobState, error: stateError } = await client
            .from("audit_jobs")
            .select("status,preview,unlocked,failure_message")
            .eq("id", data.job_id)
            .maybeSingle();
          if (stateError) {
            updateMessage("code-message", "Your project is queued. The saved job status could not be refreshed; check Saved Audits shortly.", "info");
            break;
          }
          if (jobState?.status === "preview_ready" || jobState?.status === "complete") {
            if (jobState.preview && typeof jobState.preview === "object") {
              renderCodePreview({
                ...jobState.preview,
                job_id: data.job_id,
                unlocked: jobState.unlocked === true,
                cached: false
              });
              updateMessage("code-message", jobState.unlocked
                ? "Your saved full report is ready. Opening it does not use another credit."
                : "Background scan complete. Your exact project preview is saved; unlock the full report when ready.", "success");
              await list(true);
            } else {
              updateMessage("code-message", "The background scan completed, but its preview could not be loaded. Check Saved Audits.", "error");
            }
            finished = true;
            break;
          }
          if (jobState?.status === "failed") {
            updateMessage("code-message", jobState.failure_message || "The background scan failed. Upload the project again to retry.", "error");
            finished = true;
            break;
          }
        }
        if (!finished && Date.now() - startedAt >= 360000) {
          updateMessage("code-message", "Your project is still queued or scanning. The job is saved; check Saved Audits shortly instead of uploading the same ZIP again.", "info");
          await list(true);
        }
        return;
      }
      if (!data || typeof data.overall !== "number" || !data.scores || !Array.isArray(data.top)) {
        console.error("Unexpected audit-code response:", data);
        updateMessage("code-message", "The scan service returned an incomplete response. No report was unlocked or charged.", "error");
        return;
      }

      renderCodePreview(data);
      const statusMessage = data.unlocked
        ? "This exact project scan already has an unlocked full report. Open it without another charge."
        : data.cached
          ? "Reused the exact saved project scan from the last 24 hours. No duplicate scan was started."
          : "Codebase scan complete. Your free preview is saved; use “Unlock full report” to create the detailed report for 1 credit.";
      updateMessage("code-message", statusMessage, "success");
      try {
        await list(true);
      } catch (refreshError) {
        console.warn("Audit succeeded, but the saved-audit list could not refresh:", refreshError);
      }
    } catch (error) {
      console.error("Codebase audit request failed:", error);
      updateMessage("code-message", error?.message || "The codebase scan could not be completed. Check your connection and retry.", "error");
    } finally {
      codeAuditInFlight = false;
      if (form) form.removeAttribute("aria-busy");
      if (button) {
        button.disabled = false;
        button.textContent = "Audit codebase";
      }
    }
  }

  // Direct click registration makes the visible CTA an actual action on mobile
  // as well as desktop. Enter-key submission remains supported by the form.
  $("code-submit")?.addEventListener("click", runCodebaseAudit);
  $("code-form")?.addEventListener("submit", runCodebaseAudit);

  // Preview and run the existing repair-zip Edge Function.
  const looks = {
    ember: ["#f6efff", "#2b124b", "#ee5b3c", "#fff"],
    light: ["#f8f9fa", "#111827", "#6d28d9", "#fff"],
    dark: ["#0b0e14", "#f3f4f6", "#34d399", "#06281c"],
    apple: ["#f2f2f7", "#1c1c1e", "#0066cc", "#fff"]
  };
  const paintLook = () => {
    const selected = $("look");
    const preview = $("look-preview");
    if (!selected || !preview) return;
    const [bg, ink, accent, on] = looks[selected.value] || looks.light;
    const buttonPreview = preview.querySelector("[data-template-preview-button]");
    preview.style.background = bg;
    preview.style.color = ink;
    if (buttonPreview) {
      buttonPreview.style.background = accent;
      buttonPreview.style.color = on;
    }
  };
  $("look")?.addEventListener("change", paintLook);
  paintLook();


  // AI repair: fill missing accessible text in eligible HTML pages.
  // This uses AI for suggestions but inserts only the missing text types supported by the backend.
  if (templatesStudioPage && $("repair") && !$("ai-repair")) {
    $("ai-accessibility-tool-slot")?.insertAdjacentHTML("beforeend",
      '<section class="ai-credit-tool" aria-labelledby="ai-repair-title">' +
        '<div class="ai-credit-tool-heading"><div><span class="studio-cost-pill studio-cost-pill-paid">MONTHLY ALLOWANCE OR CREDIT</span><h3 id="ai-repair-title">Accessibility repair</h3></div></div>' +
        '<p>Adds missing image descriptions, page titles, language tags and form labels to eligible HTML pages. The AI cannot see image pixels, so review image descriptions in the changelog.</p>' +
        '<button class="btn btn-primary btn-block" id="ai-repair" type="button" disabled>Run AI accessibility repair · included build or 1 credit</button>' +
        '<p id="ai-repair-message" class="notice" role="status" aria-live="polite"></p>' +
      '</section>');
    let pendingAiRepairRequestId = null;
    $("ai-repair")?.addEventListener("click", async () => {
      const button = $("ai-repair");
      const file = zipInput.files?.[0];
      const say = (message, kind = "info") => updateMessage("ai-repair-message", message, kind);
      if (!await signedIn()) return say("Log in first.", "error");
      if (!file || !isZipFile(file)) return say("Choose a project ZIP using the Choose project ZIP button above.", "error");
      if (file.size > uploadLimitMb * 1024 * 1024) return say("Your " + activePlan.toUpperCase() + " plan allows uploads up to " + uploadLimitMb + " MB.", "error");
      const validation = validateFile(file);
      if (!validation.ok) return say(validation.message, "error");
      if (!window.confirm("Use one included Plus/Pro auto-fix build if available; otherwise use 1 prepaid credit? The AI cannot see image pixels. Review the changelog before using the ZIP.")) return;

      if (!pendingAiRepairRequestId) pendingAiRepairRequestId = crypto.randomUUID();
      const body = new FormData();
      body.append("file", file, file.name);
      body.append("request_id", pendingAiRepairRequestId);
      button.disabled = true;
      say("Checking HTML accessibility and preparing the repaired ZIP…");
      try {
        const { data, error } = await client.functions.invoke("ai-repair", { body });
        if (error) return say(await errorMessage(error, "AI repair failed. Your credit was not charged."), "error");
        if (!(data instanceof Blob)) return say("The repair service returned an unexpected ZIP response. Your credit was not charged.", "error");

        const downloadUrl = URL.createObjectURL(data);
        const link = document.createElement("a");
        link.href = downloadUrl;
        link.download = "auditflow-ai-repaired.zip";
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 30000);
        pendingAiRepairRequestId = null;
        say("AI accessibility ZIP downloaded. Review AUDIT_CHANGELOG.md (or AUDIT_CHANGELOG_AI.md) and check every change.", "success");
        await refreshRepairPlanUsage();

        const { data: userResult } = await client.auth.getUser();
        if (userResult?.user) {
          const { data: profile } = await client.from("profiles").select("credits").eq("id", userResult.user.id).maybeSingle();
          if (profile) window.updateAuditFlowCredits?.(profile.credits);
        }
      } catch (error) {
        console.error("AI accessibility repair failed:", error);
        say(error?.message || "Could not connect to AI repair. Please try again.", "error");
      } finally {
        button.disabled = false;
        refreshRepairProjectPicker();
      }
    });
  }

  // Security review: return explanations and suggestions; never modify the uploaded ZIP.
  if (templatesStudioPage && $("ai-repair") && !$("suggest")) {
    $("ai-security-tool-slot")?.insertAdjacentHTML("beforeend",
      '<section class="ai-credit-tool" aria-labelledby="security-suggestions-title">' +
        '<div class="ai-credit-tool-heading"><div><span class="studio-cost-pill studio-cost-pill-paid">PAID AI · 1 CREDIT</span><h3 id="security-suggestions-title">Security fix suggestions</h3></div></div>' +
        '<p>Checks JavaScript and TypeScript for common security risks. It gives suggestions only; it does not change your files. Some findings may be false alarms.</p>' +
        '<button class="btn btn-primary btn-block" id="suggest" type="button" disabled>Get security suggestions · 1 credit</button>' +
        '<p id="suggest-message" class="notice" role="status" aria-live="polite"></p>' +
        '<div id="suggest-result" class="suggest-result" style="overflow-wrap:anywhere"></div>' +
      '</section>');
    $("suggest")?.addEventListener("click", async () => {
      const button = $("suggest");
      const box = $("suggest-result");
      const file = zipInput.files?.[0];
      const say = (message, kind = "info") => updateMessage("suggest-message", message, kind);
      if (!await signedIn()) return say("Log in first.", "error");
      if (!file || !isZipFile(file)) return say("Choose a project ZIP using the Choose project ZIP button above.", "error");
      if (file.size > uploadLimitMb * 1024 * 1024) return say("Your " + activePlan.toUpperCase() + " plan allows uploads up to " + uploadLimitMb + " MB.", "error");
      const validation = validateFile(file);
      if (!validation.ok) return say(validation.message, "error");
      if (!window.confirm("Use 1 credit for AI security fix suggestions? No files will be changed. If no matching issues are found, you will not be charged.")) return;

      const body = new FormData();
      body.append("file", file, file.name);
      button.disabled = true;
      box.replaceChildren();
      say("Reviewing JavaScript and TypeScript files for security issues…");
      try {
        const { data, error } = await client.functions.invoke("suggest-fixes", { body });
        if (error) return say(await errorMessage(error, "Security suggestions failed. Your credit was not charged."), "error");
        if (!Array.isArray(data?.suggestions)) return say("The suggestion service returned an unexpected response. Please retry.", "error");
        if (!data.suggestions.length) {
          say("No suggestions were returned. No files have been changed.", "info");
          return;
        }

        const put = (tag, text, className) => {
          const node = box.appendChild(document.createElement(tag));
          node.textContent = String(text ?? "");
          if (className) node.className = className;
          node.style.overflowWrap = "anywhere";
          return node;
        };
        data.suggestions.forEach(item => {
          put("h4", (item.title || "Security finding") + " — " + (item.path || "Project") + (item.line ? ", line " + item.line : ""));
          put("p", item.explanation || "Review this finding manually.");
          if (item.suggestion) {
            const code = put("pre", item.suggestion);
            code.style.whiteSpace = "pre-wrap";
          }
        });
        say(data.suggestions.length + " suggestion(s) ready to review. Nothing in your ZIP was modified.", "success");

        const { data: userResult } = await client.auth.getUser();
        if (userResult?.user) {
          const { data: profile } = await client.from("profiles").select("credits").eq("id", userResult.user.id).maybeSingle();
          if (profile) window.updateAuditFlowCredits?.(profile.credits);
        }
      } catch (error) {
        console.error("Security suggestions failed:", error);
        say(error?.message || "Could not connect to the suggestion service. Please try again.", "error");
      } finally {
        button.disabled = false;
        refreshRepairProjectPicker();
      }
    });
    refreshRepairProjectPicker();
  }


  // AI code repair: apply only exact, scanner-linked JavaScript/TypeScript patches.
  if ((templatesStudioPage || dashboardCodePage) && $("ai-credit-tools") && !$("ai-code-repair")) {
    $("ai-credit-tools").querySelector(".ai-credit-tool-list")?.insertAdjacentHTML("beforeend",
      '<section class="ai-credit-tool" aria-labelledby="ai-code-repair-title">' +
        '<div class="ai-credit-tool-heading"><div><span class="studio-cost-pill studio-cost-pill-paid">MONTHLY ALLOWANCE OR CREDIT</span><h3 id="ai-code-repair-title">Fix code &amp; download ZIP</h3></div></div>' +
        '<p>Repairs up to five supported JavaScript/TypeScript security findings and returns a separate downloadable project ZIP with a change log. Each patch must match the detected finding, pass syntax checks and reduce the issue on a security re-scan. Your code is never executed; review the changes and run your own tests before publishing.</p>' +
        '<button class="btn btn-primary btn-block" id="ai-code-repair" type="button" disabled>Fix supported code issues &amp; download ZIP</button>' +
        '<p id="ai-code-repair-message" class="notice" role="status" aria-live="polite"></p>' +
      '</section>');
    let pendingCodeRepairRequestId = null;
    $("ai-code-repair")?.addEventListener("click", async () => {
      const button = $("ai-code-repair");
      const file = zipInput?.files?.[0];
      const say = (message, kind = "info") => updateMessage("ai-code-repair-message", message, kind);
      if (!await signedIn()) return say("Log in first.", "error");
      if (!file || !isZipFile(file)) return say("Choose a project ZIP using the Choose project ZIP button above.", "error");
      const validation = validateFile(file);
      if (!validation.ok) return say(validation.message, "error");
      if (!validation.zip) return say("AI code repair accepts ZIP archives only.", "error");
      if (!window.confirm("Use one included Plus/Pro auto-fix build if available; otherwise use 1 prepaid credit? Only exact patches linked to supported security findings can be applied. The service checks syntax and re-scans the result but does not execute your project. Review the changelog and run your own tests before publishing.")) return;

      if (!pendingCodeRepairRequestId) pendingCodeRepairRequestId = crypto.randomUUID();
      const body = new FormData();
      body.append("file", file, file.name);
      body.append("request_id", pendingCodeRepairRequestId);
      button.disabled = true;
      say("Scanning supported code findings and preparing safely validated patches…");
      try {
        const { data, error } = await client.functions.invoke("code-repair", { body });
        if (error) {
          const status = Number(error?.context?.status ?? error?.status ?? 0);
          if (status === 410) pendingCodeRepairRequestId = null;
          return say(await errorMessage(error, "AI code repair failed. Your credit was not charged."), "error");
        }
        if (!data?.ok || typeof data.download_url !== "string") {
          return say(data?.error || "The repair service did not return a secure download link.", "error");
        }

        const link = document.createElement("a");
        link.href = data.download_url;
        link.download = "auditflow-code-repaired.zip";
        link.rel = "noopener";
        document.body.appendChild(link);
        link.click();
        link.remove();
        pendingCodeRepairRequestId = null;
        const fixCount = Number.isFinite(Number(data.fixes)) ? Number(data.fixes) : 0;
        say("Your repaired ZIP is ready (" + fixCount + " fix(es)). Review AUDITFLOW_CODE_REPAIR.md. The signed link expires in 15 minutes and the stored ZIP is automatically deleted within 24 hours. Run your own tests before publishing.", "success");
        await refreshRepairPlanUsage();

        const { data: userResult } = await client.auth.getUser();
        if (userResult?.user) {
          const { data: profile } = await client.from("profiles").select("credits").eq("id", userResult.user.id).maybeSingle();
          if (profile) window.updateAuditFlowCredits?.(profile.credits);
        }
      } catch (error) {
        console.error("AI code repair failed:", error);
        say(error?.message || "Could not connect to AI code repair. Please try again.", "error");
      } finally {
        button.disabled = false;
        refreshRepairProjectPicker();
      }
    });
    refreshRepairProjectPicker();
  }



  let pendingRestyleRequestId = null;
  $("repair")?.addEventListener("click", async () => {
    const file = zipInput.files?.[0];
    const message = $("repair-message");
    const button = $("repair");
    if (!await signedIn()) {
      updateMessage("repair-message", "Log in first.", "error");
      return;
    }
    if (!file) {
      updateMessage("repair-message", "Choose a project ZIP using the Choose project ZIP button above.", "error");
      zipInput.focus();
      return;
    }
    const validation = validateFile(file);
    if (!isZipFile(file)) {
      updateMessage("repair-message", "Fix & Restyle needs a ZIP archive. Single source files can still be audited above.", "error");
      return;
    }
    if (!validation.ok) {
      updateMessage("repair-message", validation.message, "error");
      return;
    }
    if (!pendingRestyleRequestId) pendingRestyleRequestId = crypto.randomUUID();
    const body = new FormData();
    body.append("file", file);
    body.append("look", $("look").value);
    body.append("request_id", pendingRestyleRequestId);
    button.disabled = true;
    button.textContent = "Preparing fixed ZIP…";
    updateMessage("repair-message", "Fixing your HTML and CSS. Your included monthly auto-fix build is used first when available; otherwise 1 prepaid credit is used after the ZIP is built.");
    try {
      const { data, error } = await client.functions.invoke("repair-zip", { body });
      if (error) {
        updateMessage("repair-message", await errorMessage(error, "Repair failed. Your credit was not charged."), "error");
        return;
      }
      if (!(data instanceof Blob)) {
        updateMessage("repair-message", "The repair service returned an unexpected file response.", "error");
        return;
      }
      const url = URL.createObjectURL(data);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "auditflow-fixed.zip";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      pendingRestyleRequestId = null;
      updateMessage("repair-message", "Your fixed ZIP is ready. Review AUDIT_CHANGELOG.md and test the site before publishing.", "success");
      await refreshRepairPlanUsage();

      const { data: userResult } = await client.auth.getUser();
      if (userResult?.user) {
        const { data: profile } = await client.from("profiles").select("credits").eq("id", userResult.user.id).maybeSingle();
        if (profile) window.updateAuditFlowCredits?.(profile.credits);
      }
    } catch (error) {
      console.error("ZIP repair failed", error);
      updateMessage("repair-message", error?.message || "Repair failed. Please try again.", "error");
    } finally {
      button.disabled = false;
      button.textContent = "Restyle & download ZIP · included build or 1 credit";
    }
  });

  $("report-delete")?.addEventListener("click", async () => {
    const jobId = $("report-pick")?.value;
    const button = $("report-delete");
    if (!jobId) {
      updateMessage("report-message", "Choose a saved audit to delete.", "error");
      return;
    }
    const session = await signedIn();
    if (!session?.user?.id) {
      updateMessage("report-message", "Log in to manage your saved audits.", "error");
      return;
    }
    const selectedLabel = $("report-pick").selectedOptions[0]?.textContent || "this audit";
    if (!window.confirm(`Delete ${selectedLabel}? Its saved findings and full report will also be removed. This cannot be undone.`)) return;
    button.disabled = true;
    button.textContent = "Deleting…";
    try {
      const { data, error } = await client.from("audit_jobs")
        .delete()
        .eq("id", jobId)
        .eq("user_id", session.user.id)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("Audit not found or you do not have permission to delete it.");
      $("report-result")?.replaceChildren();
      await list(true);
      updateMessage("report-message", "Audit deleted. Its saved findings were removed too.", "success");
      window.dispatchEvent(new CustomEvent("auditflow:audit-deleted", { detail: { id: jobId } }));
    } catch (error) {
      console.error("Audit deletion failed", error);
      updateMessage("report-message", error?.message || "Could not delete this audit. Please try again.", "error");
    } finally {
      button.disabled = false;
      button.textContent = "Delete selected audit";
    }
  });

  $("report-open").addEventListener("click", async () => {
    const jobId = $("report-pick").value;
    const button = $("report-open");
    $("report-result").replaceChildren();
    if (!await signedIn()) { updateMessage("report-message", "Log in to unlock a full report.", "error"); return; }
    if (!jobId) { updateMessage("report-message", "Run a website or codebase audit first.", "error"); return; }

    button.disabled = true;
    button.textContent = "Unlocking…";
    updateMessage("report-message", "Generating your full report…");
    try {
      const { data, error } = await client.functions.invoke("unlock-audit", { body: { job_id: jobId } });
      if (error) {
        updateMessage("report-message", await errorMessage(error, "Could not unlock this report."), "error");
        return;
      }
      if (!data || typeof data.summary !== "string" || !Array.isArray(data.roadmap)) {
        updateMessage("report-message", "The report returned an unexpected response.", "error");
        return;
      }
      renderFullReport(data);
      updateMessage("report-message", "Full report unlocked.", "success");
      downloads($("report-result"), data, $("report-pick").selectedOptions[0]?.textContent || "Audit");
      // Update only the visible credit balance from the user's own profile row.
      const { data: userResult } = await client.auth.getUser();
      const user = userResult?.user;
      if (user) {
        const { data: profile } = await client.from("profiles").select("credits").eq("id", user.id).maybeSingle();
        if (profile) window.updateAuditFlowCredits?.(profile.credits);
      }
    } catch (error) {
      console.error("Report unlock failed", error);
      updateMessage("report-message", "Could not unlock this report. Check your connection and try again.", "error");
    } finally {
      button.disabled = false;
      button.textContent = "Unlock full report · 1 credit";
    }
  });

  function buildMarkdown(data, title) {
    const roadmap = Array.isArray(data.roadmap) ? data.roadmap : [];
    const findings = Array.isArray(data.findings) ? data.findings : [];
    const scores = data.scores && typeof data.scores === "object" ? Object.entries(data.scores) : [];
    const newline = String.fromCharCode(10);
    return [
      "# AuditFlow AI · Full audit report",
      `Target: ${title}`,
      `Overall score: ${data.overall ?? "—"}/100`,
      "",
      "## Category scores",
      ...scores.map(([name, score]) => `- ${name}: ${score}/100`),
      "",
      "## Executive summary",
      data.summary || "",
      "",
      "## Priority roadmap",
      ...roadmap.flatMap(item => [
        "",
        `### Priority ${item.priority ?? "—"} · ${item.title || "Recommendation"}`,
        item.why || "",
        item.fix || "",
        item.prompt ? "**IDE prompt:**" : "",
        item.prompt || ""
      ]),
      "",
      `## All findings (${findings.length})`,
      ...findings.flatMap((finding, index) => [
        "",
        `### ${index + 1}. ${finding.title || "Finding"}`,
        `Category: ${finding.category || "—"} · Severity: ${finding.severity || "Unrated"} · Occurrences: ${finding.occurrences ?? "—"}`,
        finding.why || "",
        ...safeEvidence(finding).map(evidence => `- ${evidence.replaceAll(newline, " ")}`)
      ])
    ].join(newline);
  }

  function downloads(box, data, title) {
    const markdown = buildMarkdown(data, title);
    const buttonRow = add(box, "div", "", "report-downloads");
    const createButton = (label, action) => {
      const button = add(buttonRow, "button", label, "btn btn-secondary");
      button.type = "button";
      button.addEventListener("click", action);
    };
    createButton("Download Markdown", () => {
      const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "auditflow-report.md";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    });
    createButton("Save as PDF", () => {
      const printWindow = window.open("", "_blank");
      if (!printWindow) {
        updateMessage("report-message", "Allow pop-ups to print or save this report as PDF.", "error");
        return;
      }
      const documentRef = printWindow.document;
      documentRef.title = "AuditFlow AI · Full Audit Report";
      const style = documentRef.createElement("style");
      style.textContent = "@page{margin:18mm}body{font:14px/1.55 -apple-system,BlinkMacSystemFont,Arial,sans-serif;color:#171717;max-width:850px;margin:36px auto;padding:0 24px}h1,h2,h3{line-height:1.2}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f3f3f5;padding:12px;border-radius:8px}li{margin:5px 0}.muted{color:#666}";
      documentRef.head.appendChild(style);
      const main = documentRef.createElement("main");
      documentRef.body.appendChild(main);
      add(main, "p", "AUDITFLOW AI", "muted");
      add(main, "h1", "Full audit report");
      add(main, "p", title, "muted");
      add(main, "p", `Overall score: ${data.overall ?? "—"}/100`);
      add(main, "h2", "Executive summary");
      add(main, "p", data.summary || "");
      if (data.scores && typeof data.scores === "object") {
        add(main, "h2", "Category scores");
        Object.entries(data.scores).forEach(([name, score]) => add(main, "p", `${name}: ${score}/100`));
      }
      add(main, "h2", "Priority roadmap");
      (Array.isArray(data.roadmap) ? data.roadmap : []).forEach(item => {
        add(main, "h3", `Priority ${item.priority ?? "—"} · ${item.title || "Recommendation"}`);
        if (item.why) add(main, "p", item.why);
        if (item.fix) add(main, "p", item.fix);
        if (item.prompt) add(main, "pre", item.prompt);
      });
      add(main, "h2", "All findings");
      (Array.isArray(data.findings) ? data.findings : []).forEach((finding, i) => {
        add(main, "h3", `${i + 1}. ${finding.title || "Finding"}`);
        add(main, "p", `${finding.category || "—"} · ${finding.severity || "Unrated"}`);
        if (finding.why) add(main, "p", finding.why);
        safeEvidence(finding).forEach(evidence => add(main, "pre", evidence));
      });
      printWindow.addEventListener("load", () => printWindow.print(), { once: true });
      window.setTimeout(() => { try { printWindow.focus(); printWindow.print(); } catch (_) {} }, 450);
    });
  }

  signedIn().then(async session => {
    if (!session) {
      $("report-pick").replaceChildren(new Option("Log in to view your audits", ""));
      return;
    }
    try {
      const { data, error } = await client.functions.invoke("obpay", { body: { check: true } });
      if (!error && data?.added) {
        const { data: profile } = await client.from("profiles").select("credits").eq("id", session.user.id).maybeSingle();
        if (profile && $("credits")) $("credits").textContent = `${profile.credits} Credits`;
        updateMessage("credits-message", `${data.added} credit(s) added. Your balance is updated.`, "success");
      }
    } catch (error) {
      console.error("Payment confirmation check failed", error);
    }
  });

  const observer = new MutationObserver(() => list());
  ["recent-audits", "audit-result"].forEach(id => {
    const target = $(id);
    if (target) observer.observe(target, { childList: true, subtree: false });
  });
  list();
})();