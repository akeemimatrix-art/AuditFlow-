// Codebase audit, complete reports and credit navigation.
// Uses the authenticated Supabase client created by app.js.
(() => {
  const $ = id => document.getElementById(id);
  const client = window.auditFlowSupabase || (typeof db !== "undefined" ? db : null);
  const slot = $("codebase-slot") || $("audit-result");
  if (!slot) return;
  if (!client) {
    slot.innerHTML = '<div class="card empty-state">The secure audit service did not load. Refresh the page and try again.</div>';
    return;
  }

  if (!$("code-form")) slot.insertAdjacentHTML("beforeend", `
    <form class="card audit-card code-audit-card" id="code-form">
      <div class="card-head">
        <span class="icon-box" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/></svg></span>
        <div><span class="eyebrow">Codebase audit</span><h2>Upload a project</h2></div>
      </div>
      <div class="field">
        <span class="zip-field-label" id="zip-limit-label">Project ZIP · sign in to see your upload limit</span>
        <div class="zip-upload-dropzone" id="code-dropzone" role="group" aria-label="Choose or drop a project ZIP">
          <span class="zip-upload-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/></svg></span>
          <strong>Choose a project ZIP</strong>
          <span>Use the file picker below or drop the ZIP here.</span>
          <input id="code-zip" class="zip-native-input" type="file" accept=".zip,application/zip" aria-label="Choose project ZIP" required>
          <span class="zip-file-name" id="code-file-name">No file selected</span>
        </div>
      </div>
      <button class="btn btn-primary btn-block" id="code-submit" type="submit">Audit codebase</button>
      <p id="code-message" class="notice" role="status" aria-live="polite"></p>
      <div id="code-result" class="code-result"></div>
    </form>
    <section class="card audit-card report-picker-card" aria-labelledby="full-report-title">
      <div class="card-head">
        <span class="icon-box" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6zM14 3v5h5M9 12h6M9 16h6"/></svg></span>
        <div><span class="eyebrow">Your findings</span><h2 id="full-report-title">Full report</h2></div>
      </div>
      <div class="field">
        <label for="report-pick">Choose an audit</label>
        <select id="report-pick" required><option value="">Loading your audits…</option></select>
      </div>
      <button class="btn btn-primary btn-block" id="report-open" type="button">Unlock full report · 1 credit</button>
      <p id="report-message" class="notice" role="status" aria-live="polite"></p>
      <div id="report-result" class="full-report-result"></div>
    </section>`);
  if (!$("code-form")) return;

  const zipInput = $("code-zip");
  const dropZone = $("code-dropzone");
  const fileName = $("code-file-name");
  const limitLabel = $("zip-limit-label");
  let uploadLimitMB = 2;

  const signedIn = async () => {
    const { data, error } = await client.auth.getSession();
    return error ? null : data.session;
  };
  const refreshUploadLimit = async session => {
    uploadLimitMB = 2;
    if (session?.user?.id) {
      try {
        const { data: profile, error } = await client.from("profiles")
          .select("credits,plan,plan_until")
          .eq("id", session.user.id)
          .maybeSingle();
        const activePlan = profile?.plan && profile.plan !== "free" &&
          Number.isFinite(Date.parse(profile.plan_until || "")) &&
          Date.parse(profile.plan_until) > Date.now();
        if (!error && ((Number(profile?.credits) || 0) > 0 || activePlan)) uploadLimitMB = 10;
      } catch (error) {
        console.warn("Could not read ZIP upload allowance; using free limit.", error);
      }
    }
    if (limitLabel) {
      limitLabel.textContent = session
        ? `Project ZIP · up to ${uploadLimitMB} MB`
        : "Project ZIP · sign in to upload (free limit 2 MB)";
    }
    return uploadLimitMB;
  };
  const showSelectedZip = file => {
    fileName.textContent = file
      ? `${file.name} · ${Math.max(1, Math.round(file.size / 1024))} KB`
      : "No file selected";
  };
  const validateZip = file => {
    if (!file) return "Choose a ZIP file first.";
    if (!file.name.toLowerCase().endsWith(".zip")) return "Choose a ZIP archive.";
    if (file.size > uploadLimitMB * 1024 * 1024) return `Your current upload limit is ${uploadLimitMB} MB. Choose a smaller ZIP or add credits.`;
    return "";
  };

  zipInput.addEventListener("change", async () => {
    const session = await signedIn();
    await refreshUploadLimit(session);
    const file = zipInput.files?.[0];
    showSelectedZip(file);
    const issue = file ? validateZip(file) : "";
    updateMessage("code-message", issue, issue ? "error" : "info");
  });

  ["dragenter", "dragover"].forEach(type => dropZone.addEventListener(type, event => {
    event.preventDefault();
    dropZone.classList.add("is-dragging");
  }));
  ["dragleave", "drop"].forEach(type => dropZone.addEventListener(type, event => {
    event.preventDefault();
    dropZone.classList.remove("is-dragging");
  }));
  dropZone.addEventListener("drop", async event => {
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    await refreshUploadLimit(await signedIn());
    const issue = validateZip(file);
    if (issue) {
      updateMessage("code-message", issue, "error");
      return;
    }
    try {
      if (typeof DataTransfer === "undefined") throw new Error("DataTransfer unavailable");
      const transfer = new DataTransfer();
      transfer.items.add(file);
      zipInput.files = transfer.files;
      showSelectedZip(file);
      updateMessage("code-message", "");
    } catch (error) {
      console.warn("This browser cannot attach a dropped file. Use the visible file picker.", error);
      updateMessage("code-message", "Use the Choose File control to select this ZIP.", "info");
    }
  });
  signedIn().then(refreshUploadLimit);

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
    const session = await signedIn();
    if (!session) {
      select.replaceChildren(new Option("Log in to view your audits", ""));
      return;
    }
    const { data, error } = await client.from("audit_jobs")
      .select("id,url,created_at,status")
      .not("preview", "is", null)
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) {
      select.replaceChildren(new Option("Could not load audits", ""));
      updateMessage("report-message", "Could not load your saved audits. Refresh and try again.", "error");
      return;
    }
    const rows = data || [];
    const selected = preferNewest ? "" : select.value;
    select.replaceChildren();
    if (!rows.length) {
      select.add(new Option("No completed audits yet", ""));
      return;
    }
    rows.forEach(audit => {
      const label = audit.url?.startsWith("zip:")
        ? audit.url.replace(/^zip:/, "ZIP · ")
        : (audit.url || "Website audit");
      select.add(new Option(label, audit.id));
    });
    if (selected && rows.some(audit => audit.id === selected)) select.value = selected;
    else select.value = rows[0].id;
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
    add(out, "p", `${Number(data.total) || 0} finding types detected. Unlock the full report to see evidence and remediation.`, "code-preview-footnote");
  };

  const renderFullReport = data => {
    const out = $("report-result");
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
        const meta = [finding.category, finding.occurrences ? `${finding.occurrences} occurrence(s)` : ""].filter(Boolean).join(" · ");
        if (meta) add(card, "p", meta, "report-finding-meta");
        if (finding.why) add(card, "p", finding.why, "report-finding-why");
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

  $("code-form").addEventListener("submit", async event => {
    event.preventDefault();
    const file = $("code-zip").files?.[0];
    const button = $("code-submit");
    $("code-result").replaceChildren();
    updateMessage("code-message", "");
    const session = await signedIn();
    if (!session) { updateMessage("code-message", "Log in before uploading a project.", "error"); return; }
    await refreshUploadLimit(session);
    const validation = validateZip(file);
    if (validation) { updateMessage("code-message", validation, "error"); return; }

    const body = new FormData();
    body.append("file", file);
    button.disabled = true;
    button.textContent = "Scanning…";
    updateMessage("code-message", "Scanning your project files…");
    try {
      const { data, error } = await client.functions.invoke("audit-code", { body });
      if (error) {
        const message = await errorMessage(error, "The scan failed. Try again.");
        const expired = /log in first|invalid jwt|unauthorized|401/i.test(message);
        updateMessage("code-message", expired ? "Your sign-in expired. Log in again, then retry the ZIP upload." : message, "error");
        return;
      }
      if (!data || typeof data.overall !== "number" || !data.scores || !Array.isArray(data.top)) {
        updateMessage("code-message", "The scan returned an unexpected response.", "error");
        return;
      }
      renderCodePreview(data);
      updateMessage("code-message", "Codebase audit complete. It has been added to your report list.", "success");
      await list(true);
    } catch (error) {
      console.error("Code audit failed", error);
      updateMessage("code-message", "The scan failed. Check your connection and try again.", "error");
    } finally {
      button.disabled = false;
      button.textContent = "Audit codebase";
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
        if (profile && $("credits")) $("credits").textContent = `${profile.credits} Credits`;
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

  // Credit purchase remains on the dedicated country-aware checkout page.
  document.addEventListener("click", event => {
    const trigger = event.target?.closest?.("#add-credits");
    if (!trigger) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    location.href = "credits.html";
  }, true);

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