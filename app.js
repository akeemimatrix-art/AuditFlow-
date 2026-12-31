// AuditFlow AI frontend. The Supabase publishable key is safe for browser use.
// Use the one browser client initialized before app.js.
const db = window.auditFlowSupabase || null;
const APP_HOME = new URL("portal.html", location.href).href;
const $ = (id) => document.getElementById(id);

function setNotice(element, message, type = "info") {
  if (!element) return;
  element.textContent = message || "";
  element.className = message ? `notice notice-${type}` : "notice";
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
function formatHumanDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const today = new Date();
  const dayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const dateStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const days = Math.round((dayStart - dateStart) / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days === -1) return "Tomorrow";
  const options = { month: "short", day: "numeric" };
  if (date.getFullYear() !== today.getFullYear()) options.year = "numeric";
  return new Intl.DateTimeFormat(undefined, options).format(date);
}
function updateAuditFlowCredits(value) {
  const credits = Math.max(0, Math.floor(Number(value) || 0));
  if ($("credits")) $("credits").textContent = `${credits} Credits`;
  if ($("dashboard-credits-number")) $("dashboard-credits-number").textContent = String(credits);
}
window.updateAuditFlowCredits = updateAuditFlowCredits;

function updateDashboardPlanStatus(profile) {
  const card = $("dashboard-plan-card");
  if (!card) return;
  if (!profile) {
    card.hidden = false;
    card.dataset.plan = "unknown";
    $("dashboard-plan-title").textContent = "Plan details unavailable";
    $("dashboard-plan-note").textContent = "We couldn't load your plan status. You can still compare the available plans.";
    $("dashboard-plan-link").textContent = "View plans";
    return;
  }

  const plan = String(profile.plan || "free").toLowerCase();
  const expiry = profile.plan_until ? new Date(profile.plan_until) : null;
  const hasExpiry = expiry && Number.isFinite(expiry.getTime());
  const paidTier = ["plus", "pro"].includes(plan);
  const activePaid = paidTier && hasExpiry && expiry.getTime() > Date.now();
  card.hidden = false;

  if (activePaid) {
    card.dataset.plan = plan;
    $("dashboard-plan-title").textContent = plan.toUpperCase() + " plan";
    $("dashboard-plan-note").textContent = "Your plan is active until " +
      new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" }).format(expiry) + ".";
    $("dashboard-plan-link").textContent = "View plan details";
    return;
  }

  card.dataset.plan = "free";
  $("dashboard-plan-title").textContent = "Free plan";
  if (paidTier && hasExpiry) {
    $("dashboard-plan-note").textContent = "Your previous " + plan.toUpperCase() +
      " access expired on " + new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" }).format(expiry) +
      ". You're now on Free: 3 previews per day. Upgrade to unlock full reports and higher limits.";
  } else if (paidTier) {
    $("dashboard-plan-note").textContent = "Your paid plan is not currently active. You're on Free: 3 previews per day. Upgrade to unlock full reports and higher limits.";
  } else {
    $("dashboard-plan-note").textContent = "You're on Free: 3 previews per day, with preview reports and code uploads up to 2 MB. Upgrade for full reports, fix guidance and higher limits.";
  }
  $("dashboard-plan-link").textContent = "See plans & upgrade";
}

function scoreClass(score) {
  if (score >= 85) return "score-good";
  if (score >= 60) return "score-mid";
  return "score-low";
}
function navCurrent(page) {
  document.querySelectorAll("[data-nav]").forEach((link) => {
    const current = link.dataset.nav === page;
    if (current) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

function resolveActiveNavigationItem() {
  const path = location.pathname.toLowerCase();
  const params = new URLSearchParams(location.search);
  if (path.endsWith("/settings.html") || path === "/settings.html") return "settings";
  if (path.endsWith("/pricing.html") || path === "/pricing.html") return "plans";
  if (path.endsWith("/credits.html") || path === "/credits.html") return "credits";
  if (path.endsWith("/templates.html") || path === "/templates.html") return "templates";
  if (path.endsWith("/login.html") || path === "/login.html") return "login";
  if (path.endsWith("/signup.html") || path === "/signup.html") return "signup";
  if (location.hash === "#explore") return "explore";
  if (location.hash === "#history") return "history";
  if (location.hash === "#docs") return "docs";
  if (params.get("from") === "plan" && params.get("focus") === "website") return "plan-website";
  if (params.get("from") === "plan" && params.get("focus") === "code") return "plan-code";
  return ({ website: "website", code: "code", report: "report", fix: "fix", sample: "sample" })[params.get("focus")] || "dashboard";
}
function setupNavigationGroups() {
  const active = resolveActiveNavigationItem();
  const groups = {
    dashboard: ["dashboard", "explore", "website", "code", "report", "history"],
    templates: ["templates"],
    plan: ["plans", "plan-website", "plan-code"],
    account: ["settings", "credits", "login", "signup"],
    help: ["docs"]
  };
  const setExpanded = (button, panel, expanded) => {
    button.setAttribute("aria-expanded", String(expanded));
    panel.hidden = !expanded;
  };
  document.querySelectorAll("[data-nav-group-toggle]").forEach(button => {
    const group = button.dataset.navGroupToggle;
    const panel = document.getElementById(button.getAttribute("aria-controls"));
    if (!panel) return;
    const groupActive = groups[group]?.includes(active) || false;
    button.dataset.activeGroup = String(groupActive);
    setExpanded(button, panel, groupActive);
    button.addEventListener("click", () => {
      setExpanded(button, panel, button.getAttribute("aria-expanded") !== "true");
    });
  });
  navCurrent(active);
}

function setupHeaderControls() {
  const toggle = $("menu-toggle");
  const drawer = $("site-drawer");
  const backdrop = $("drawer-backdrop");
  const close = $("drawer-close");
  // Auth-only pages do not render the dashboard drawer; do not abort their form setup.
  if (!drawer) return;
  const compact = window.matchMedia("(max-width: 959px)");
  let open = false;

  const renderLayout = () => {
    const isCompact = compact.matches;
    drawer.hidden = isCompact ? !open : false;
    drawer.setAttribute("aria-hidden", String(isCompact && !open));
    if (isCompact && open) drawer.setAttribute("aria-modal", "true");
    else drawer.removeAttribute("aria-modal");
    if (backdrop) backdrop.hidden = !isCompact || !open;
    if (toggle) {
      toggle.hidden = !isCompact;
      toggle.setAttribute("aria-expanded", String(isCompact && open));
    }
    if (close) close.hidden = !isCompact;
    document.body.style.overflow = isCompact && open ? "hidden" : "";
  };
  const setDrawerOpen = value => {
    if (!compact.matches) return;
    open = value;
    renderLayout();
    if (open) close?.focus();
    else toggle?.focus();
  };

  toggle?.addEventListener("click", () => setDrawerOpen(!open));
  close?.addEventListener("click", () => setDrawerOpen(false));
  backdrop?.addEventListener("click", () => setDrawerOpen(false));
  drawer?.querySelectorAll("[data-drawer-link]").forEach(link =>
    link.addEventListener("click", () => { if (compact.matches) setDrawerOpen(false); })
  );
  document.addEventListener("keydown", event => {
    if (!compact.matches || !open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      setDrawerOpen(false);
      return;
    }
    if (event.key === "Tab") {
      const focusable = [...drawer.querySelectorAll('a[href]:not([hidden]), button:not([disabled]):not([hidden]), input:not([disabled]):not([hidden]), [tabindex]:not([tabindex="-1"]):not([hidden])')]
        .filter(element => element.getClientRects().length > 0);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !drawer.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });
  if (typeof compact.addEventListener === "function") compact.addEventListener("change", () => {
    open = false;
    renderLayout();
  });
  else compact.addListener(() => { open = false; renderLayout(); });
  renderLayout();
}
function restoreRequestedFocus() {
  const request = new URLSearchParams(location.search).get("focus");
  const targetId = { website: "audit-form", code: "code-form", report: "report-pick", fix: "template-section", sample: "sample-headings" }[request];
  if (!targetId) return;
  window.setTimeout(() => {
    const target = $(targetId);
    if (!target) return;
    target.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    if (request === "website") $("audit-url")?.focus({ preventScroll: true });
    if (request === "code") $("code-zip")?.focus({ preventScroll: true });
    if (request === "report") target.focus({ preventScroll: true });
    const url = new URL(location.href);
    url.searchParams.delete("focus");
    if (request === "website") url.hash = "#dashboard";
    history.replaceState({}, "", url);
  }, 180);
}

function setupDashboardRouter() {
  const sections = ["dashboard", "explore", "history", "docs"];
  if (!sections.some((id) => $(id))) return;
  const route = () => {
    const requestedFocus = new URLSearchParams(location.search).get("focus");
    // The website URL form now lives on Home. Keep old ?focus=website#explore
    // links working by routing them to the dashboard before focusing the form.
    const page = requestedFocus === "website"
      ? "dashboard"
      : (sections.includes(location.hash.slice(1)) ? location.hash.slice(1) : "dashboard");
    sections.forEach((id) => { if ($(id)) $(id).hidden = id !== page; });
    navCurrent(page);
  };
  window.addEventListener("hashchange", route);
  route();
}
async function loadDashboard() {
  if (!db) return;
  const { data: userResult } = await db.auth.getUser();
  const user = userResult?.user;
  if (!user) {
    updateAuditFlowCredits(0);
    updateDashboardPlanStatus(null);
    $("total-audits") && ($("total-audits").textContent = "0");
    $("average-score") && ($("average-score").textContent = "—");
    renderRecentAudits([]);
    renderHistoryAudits([]);
    return;
  }
  const { data: profile } = await db.from("profiles").select("credits,plan,plan_until").eq("id", user.id).maybeSingle();
  updateDashboardPlanStatus(profile);
  if (profile) updateAuditFlowCredits(profile.credits);

  const [countResult, auditsResult] = await Promise.all([
    db.from("audit_jobs").select("id", { count: "exact", head: true }).eq("user_id", user.id).neq("status", "failed"),
    db.from("audit_jobs").select("id,url,created_at,preview,status").eq("user_id", user.id).neq("status", "failed").order("created_at", { ascending: false }).limit(100)
  ]);
  const audits = auditsResult.data || [];
  if ($("total-audits")) $("total-audits").textContent = String(countResult.count ?? audits.length);
  const scores = audits.map((audit) => Number(audit.preview?.overall)).filter((score) => Number.isFinite(score));
  if ($("average-score")) $("average-score").textContent = scores.length
    ? `${Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length)}/100`
    : "—";
  renderRecentAudits(audits.slice(0, 3));
  renderHistoryAudits(audits);
}
window.addEventListener("auditflow:audit-deleted", () => { loadDashboard(); });

async function deleteSavedAudit(jobId, button) {
  if (!db || !jobId) return;
  const { data: authResult, error: authError } = await db.auth.getUser();
  const user = authResult?.user;
  if (authError || !user) {
    window.alert("Log in to delete your saved audits.");
    return;
  }
  if (!window.confirm("Delete this audit and its saved findings? This cannot be undone.")) return;
  const original = button?.textContent || "Delete";
  if (button) { button.disabled = true; button.textContent = "Deleting…"; }
  try {
    const { data, error } = await db.from("audit_jobs")
      .delete()
      .eq("id", jobId)
      .eq("user_id", user.id)
      .select("id");
    if (error) throw error;
    if (!data?.length) throw new Error("Audit not found or you do not have permission to delete it.");
    const status = $("audit-delete-status");
    if (status) {
      status.textContent = "Audit deleted. Its saved findings were removed too.";
      status.className = "notice notice-success";
    }
    await loadDashboard();
    window.dispatchEvent(new CustomEvent("auditflow:audit-deleted", { detail: { id: jobId } }));
  } catch (error) {
    console.error("Audit deletion failed", error);
    window.alert(error?.message || "Could not delete this audit. Please try again.");
    if (button) { button.disabled = false; button.textContent = original; }
  }
}

function renderHistoryAudits(audits) {
  const target = $("history-audits");
  if (!target) return;
  target.setAttribute("aria-busy", "false");
  if (!audits.length) {
    target.innerHTML = '<div class="card empty-state">No saved audits yet. Run an audit from the Dashboard to see it here.</div>';
    return;
  }
  target.innerHTML = audits.map((audit) => {
    const score = Number.isFinite(Number(audit.preview?.overall)) ? Number(audit.preview.overall) : null;
    const date = formatHumanDate(audit.created_at);
    return `<article class="card audit-row"><div class="audit-main"><div class="audit-url">${escapeHtml(audit.url || "Website audit")}</div><div class="audit-meta">${date}</div></div><div class="audit-right">${score === null ? '<span class="pill">In progress</span>' : `<span class="score ${scoreClass(score)}">Score: ${score}/100</span>`}<button class="audit-delete-button" type="button" data-delete-audit="${escapeHtml(audit.id)}">Delete</button></div></article>`;
  }).join("");
  target.querySelectorAll("[data-delete-audit]").forEach(button => {
    button.addEventListener("click", () => deleteSavedAudit(button.dataset.deleteAudit, button));
  });
}
function renderRecentAudits(audits) {
  const target = $("recent-audits");
  if (!target) return;
  target.setAttribute("aria-busy", "false");
  if (audits.length) {
    target.innerHTML = audits.map((audit) => {
      const score = Number.isFinite(Number(audit.preview?.overall)) ? Number(audit.preview.overall) : null;
      const date = formatHumanDate(audit.created_at);
      const url = escapeHtml(audit.url || "Website audit");
      return `<article class="card audit-row">
        <div class="audit-main"><div class="audit-url">${url}</div><div class="audit-meta">${date}</div></div>
        <div class="audit-right">${score === null ? '<span class="pill">In progress</span>' : `<span class="score ${scoreClass(score)}">Score: ${score}/100</span>`}
          <a class="text-link" href="#history" data-report-link>View Report</a>
          <button class="audit-delete-button" type="button" data-delete-audit="${escapeHtml(audit.id)}">Delete</button>
        </div>
      </article>`;
    }).join("");
    target.querySelectorAll("[data-delete-audit]").forEach(button => {
      button.addEventListener("click", () => deleteSavedAudit(button.dataset.deleteAudit, button));
    });
    target.querySelectorAll("[data-report-link]").forEach((link) => link.addEventListener("click", (event) => {
      event.preventDefault();
      location.hash = "history";
    }));
    return;
  }
  target.innerHTML = '<div class="card empty-state"><p>No audits yet.</p><a class="text-link" href="#explore">Explore audit tools</a></div>';
}
async function setupAuditForm() {
  const form = $("audit-form");
  if (!form || !db) return;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button[type=submit]");
    const notice = $("audit-message");
    const url = $("audit-url").value.trim();
    if (!url) return setNotice(notice, "Enter a website address to continue.", "error");
    const { data: userResult } = await db.auth.getUser();
    if (!userResult?.user) return setNotice(notice, "Please sign up or log in before running an audit. Use the Settings/API area to manage your account.", "error");
    button.disabled = true;
    button.textContent = "Running Audit...";
    setNotice(notice, "Auditing. This can take up to a minute.", "info");
    try {
      const { data, error } = await db.functions.invoke("run-audit", { body: { url } });
      if (error) {
        let message = "The audit failed. Please try again.";
        try { const body = await error.context?.json?.(); if (body?.error) message = body.error; } catch (_) {}
        setNotice(notice, message, "error");
        return;
      }
      renderAuditResult(data);
      const auditMessage = data?.unlocked
        ? "Reused the full report already unlocked for this exact website. No additional credit is needed."
        : data?.cached
          ? "Reused the saved preview for this exact website. No duplicate audit was started."
          : "Audit completed successfully.";
      setNotice(notice, auditMessage, "success");
      await loadDashboard();
    } catch (error) {
      setNotice(notice, error?.message || "The audit failed. Please try again.", "error");
    } finally {
      button.disabled = false;
      button.textContent = "Run Audit";
    }
  });
}
function renderAuditResult(data) {
  const target = $("audit-result");
  if (!target) return;
  const scoreMarkup = Object.entries(data?.scores || {}).map(([name, value]) =>
    `<div class="preference-row"><span class="preference-label">${escapeHtml(name)}</span><strong>${escapeHtml(value)}/100</strong></div>`).join("");
  const findings = (data?.top || []).map((finding) =>
    `<div class="preference-row"><span class="preference-label">${escapeHtml(finding.title)}</span><span>${escapeHtml(finding.value || "")}</span></div>`).join("");
  const requestedUrl = String(data?.requested_url || data?.url || "");
  const auditedUrl = String(data?.audited_url || data?.url || "");
  const urlNotice = data?.redirected === true && requestedUrl && auditedUrl
    ? `<p class="key-note">PageSpeed followed a redirect. Submitted address: ${escapeHtml(requestedUrl)}. Audited destination: ${escapeHtml(auditedUrl)}.</p>`
    : auditedUrl
      ? `<p class="key-note">Audited website: ${escapeHtml(auditedUrl)}</p>`
      : "";
  const alreadyUnlocked = data?.unlocked === true;
  const unlockLabel = alreadyUnlocked
    ? "View saved full report · no extra charge"
    : "Unlock full report · 1 credit";
  const unlockDescription = alreadyUnlocked
    ? "Your full report for this exact website is already unlocked. Open it without another credit."
    : "Unlock the AI-written summary and prioritized action plan for 1 credit.";
  const unlockMarkup = data?.job_id
    ? `<div class="full-report-cta"><div><strong>${alreadyUnlocked ? "Full report already unlocked" : "Want the full report?"}</strong><p>${unlockDescription}</p></div><button class="btn btn-primary" id="unlock-report" type="button" data-job-id="${escapeHtml(data.job_id)}" data-already-unlocked="${alreadyUnlocked ? "true" : "false"}">${unlockLabel}</button></div>`
    : `<p class="notice">This preview could not be linked to a report. Please run the audit again.</p>`;
  target.innerHTML = `<div class="card page-panel">
    <p class="eyebrow">Audit preview</p>
    <h2>Overall score: ${escapeHtml(data?.overall ?? "—")}/100</h2>
    <p style="margin:8px 0 14px">${escapeHtml(data?.total ?? 0)} issues found.</p>
    ${urlNotice}
    <h3>Audit scores</h3>${scoreMarkup}
    <h3 style="margin-top:16px">Top findings</h3>${findings || "<p>No findings were returned.</p>"}
    ${unlockMarkup}
  </div>`;
  $("unlock-report")?.addEventListener("click", (event) => {
    const button = event.currentTarget;
    unlockAuditReport(button.dataset.jobId, button, button.dataset.alreadyUnlocked === "true");
  });
  target.scrollIntoView({ block: "start" });
}
async function unlockAuditReport(jobId, button, alreadyUnlocked = false) {
  const notice = $("audit-message");
  if (!jobId || !db) return setNotice(notice, "The report could not be identified. Run the audit again.", "error");
  button.disabled = true;
  button.textContent = alreadyUnlocked ? "Loading saved report..." : "Generating full report...";
  setNotice(notice, alreadyUnlocked
    ? "Loading the full report already unlocked for this exact website. No additional credit will be used."
    : "Unlocking your report. One credit is reserved; it is automatically returned if generation fails.", "info");
  try {
    const { data, error } = await db.functions.invoke("unlock-audit", { body: { job_id: jobId } });
    if (error) {
      let message = "The full report could not be generated.";
      try { const body = await error.context?.json?.(); if (body?.error) message = body.error; } catch (_) {}
      throw new Error(message);
    }
    if (!data || typeof data.summary !== "string" || !Array.isArray(data.roadmap)) {
      throw new Error(data?.error || "The report response was incomplete.");
    }
    renderFullAuditReport(data);
    setNotice(notice, alreadyUnlocked
      ? "Saved full report opened. No additional credit was used."
      : "Full report unlocked. One credit was used.", "success");
    await loadDashboard();
  } catch (error) {
    setNotice(notice, error?.message || "The full report could not be generated.", "error");
    button.disabled = false;
    button.textContent = alreadyUnlocked
      ? "Try opening saved report · no charge"
      : "Try unlocking again · 1 credit";
  }
}
function renderFullAuditReport(report) {
  const target = $("audit-result");
  if (!target) return;
  const reportRequestedUrl = String(report?.requested_url || "");
  const reportAuditedUrl = String(report?.audited_url || reportRequestedUrl);
  const reportUrlNotice = report?.redirected === true && reportRequestedUrl && reportAuditedUrl
    ? `<p class="key-note">Requested address: ${escapeHtml(reportRequestedUrl)}. PageSpeed audited the final destination: ${escapeHtml(reportAuditedUrl)}.</p>`
    : reportAuditedUrl
      ? `<p class="key-note">Audited website: ${escapeHtml(reportAuditedUrl)}</p>`
      : "";
  const roadmap = report.roadmap.map((item, index) =>
    `<article class="report-roadmap-item">
      <div class="report-roadmap-head"><span class="eyebrow">Priority ${escapeHtml(item.priority ?? index + 1)}</span><h4>${escapeHtml(item.title || `Action ${index + 1}`)}</h4></div>
      <p><strong>Why it matters</strong><br>${escapeHtml(item.why || "No explanation provided.")}</p>
      <p><strong>Recommended fix</strong><br>${escapeHtml(item.fix || "No fix provided.")}</p>
      <div class="report-prompt"><strong>AI coding prompt</strong><p>${escapeHtml(item.prompt || "No prompt provided.")}</p></div>
    </article>`).join("");
  target.innerHTML = `<div class="card page-panel full-audit-report">
    <p class="eyebrow">Full report unlocked</p>
    <h2>Website audit report</h2>
    ${reportUrlNotice}
    <div class="full-report-summary"><h3>Executive summary</h3><p>${escapeHtml(report.summary)}</p></div>
    <h3 class="report-roadmap-title">Prioritized action plan</h3>
    <div class="report-roadmap">${roadmap || "<p>No roadmap items were returned.</p>"}</div>
  </div>`;
  target.scrollIntoView({ block: "start" });
}
function setupCreditsButton() {
  const control = $("add-credits");
  if (!control) return;
  // Prefer a native checkout link; retain a redirect fallback for older cached markup.
  if (control.tagName === "A" && control.getAttribute("href")) return;
  control.addEventListener("click", event => {
    event.preventDefault();
    location.assign("credits.html");
  });
}
async function setupSignup() {
  const form = $("auth-form");
  if (!form) return;
  if (!db) {
    setNotice($("auth-message"), "The secure sign-in service did not load. Refresh the page and try again.", "error");
    return;
  }

  const params = new URLSearchParams(location.search);
  const mode = form.dataset.authMode || (params.get("mode") === "login" ? "login" : "signup");
  const login = mode === "login";
  const oauthError = params.get("oauth_error") || "";
  const requestedNext = params.get("next") || "";
  const requestedNextPage = requestedNext.split(/[?#]/, 1)[0];
  const safePostAuthPages = new Set(["portal.html", "templates.html", "credits.html", "pricing.html", "settings.html"]);
  const postAuthTarget = safePostAuthPages.has(requestedNextPage)
    ? new URL(requestedNext, location.href).href
    : APP_HOME;
  const title = $("auth-title");
  const subtitle = $("auth-subtitle");
  const submit = $("auth-submit");
  const fullname = $("fullname-field");
  const confirm = $("confirm-field");
  const fullnameInput = $("full-name");
  const confirmInput = $("confirm-password");
  const modePrompt = $("mode-prompt");
  const modeLink = $("mode-link");
  const googleButton = $("google-signin");

  if (title) title.textContent = login ? "Welcome back" : "Create your account";
  if (subtitle) subtitle.textContent = login
    ? "Log in to continue to your WebVeriq workspace."
    : "Create an account to audit websites and codebases.";
  if (submit) submit.textContent = login ? "Log in" : "Create account";
  if (fullname) fullname.hidden = login;
  if (confirm) confirm.hidden = login;
  if (fullnameInput) fullnameInput.required = !login;
  if (confirmInput) confirmInput.required = !login;
  if (modePrompt) modePrompt.textContent = login ? "New to WebVeriq?" : "Already have an account?";
  if (modeLink) {
    modeLink.textContent = login ? "Create account" : "Log in";
    const switchPage = login ? "signup.html" : "login.html";
    modeLink.href = requestedNext
      ? switchPage + "?next=" + encodeURIComponent(requestedNext)
      : switchPage;
  }

  if (oauthError === "google") {
    setNotice(
      $("auth-message"),
      "Google sign-in could not finish. Your account was not signed in. Please try again; if it keeps happening, contact support.",
      "error"
    );
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const notice = $("auth-message");
    const email = $("auth-email")?.value.trim() || "";
    const password = $("password")?.value || "";

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setNotice(notice, "Enter a valid email address.", "error");
      $("auth-email")?.focus();
      return;
    }
    if (!password) {
      setNotice(notice, "Enter your password.", "error");
      $("password")?.focus();
      return;
    }
    if (!login && password.length < 8) {
      setNotice(notice, "For a new account, use a password with at least 8 characters.", "error");
      $("password")?.focus();
      return;
    }
    if (!login && password !== (confirmInput?.value || "")) {
      setNotice(notice, "The passwords do not match.", "error");
      confirmInput?.focus();
      return;
    }

    submit.disabled = true;
    submit.textContent = login ? "Signing in…" : "Creating account…";
    setNotice(notice, login ? "Signing you in securely…" : "Creating your account…", "info");
    try {
      const result = login
        ? await db.auth.signInWithPassword({ email, password })
        : await db.auth.signUp({
            email,
            password,
            options: {
              data: { full_name: fullnameInput?.value.trim() || "" },
              emailRedirectTo: postAuthTarget
            }
          });

      if (result.error) {
        const message = login && /invalid login credentials/i.test(result.error.message)
          ? "Email or password is incorrect. Check both and try again."
          : result.error.message;
        setNotice(notice, message, "error");
        return;
      }

      if (!login && !result.data.session) {
        setNotice(notice, "Your account has been created. Check your inbox to confirm your email, then log in.", "success");
        form.reset();
        return;
      }

      const { data: sessionData, error: sessionError } = await db.auth.getSession();
      if (sessionError || !sessionData.session) {
        setNotice(notice, "Your sign-in was accepted, but the session could not be saved. Try signing in once more.", "error");
        return;
      }
      location.assign(postAuthTarget);
    } catch (error) {
      console.error("WebVeriq authentication failed", error);
      setNotice(notice, error?.message || "Sign-in failed. Check your connection and try again.", "error");
    } finally {
      submit.disabled = false;
      submit.textContent = login ? "Log in" : "Create account";
    }
  });

  googleButton?.addEventListener("click", async () => {
    googleButton.disabled = true;
    setNotice($("auth-message"), "Opening Google sign-in…", "info");
    try {
      const { error } = await db.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: postAuthTarget }
      });
      if (error) {
        setNotice($("auth-message"), error.message, "error");
        googleButton.disabled = false;
      }
    } catch (error) {
      console.error("Google sign-in failed", error);
      setNotice($("auth-message"), error?.message || "Google sign-in could not start.", "error");
      googleButton.disabled = false;
    }
  });
}
async function setupSettings() {
  if (!db || !$("settings-page")) return;
  const notice = $("settings-message");
  const { data: userResult, error } = await db.auth.getUser();
  const user = userResult?.user;
  if (error || !user) {
    setNotice(notice, "Please log in to manage your profile and settings.", "info");
    $("profile-form").hidden = true;
    $("login-required").hidden = false;
    return;
  }
  $("profile-form").hidden = false;
  $("login-required").hidden = true;
  $("profile-summary").hidden = false;
  const profileName = user.user_metadata?.full_name || user.user_metadata?.name || "Your profile";
  const initials = profileName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase() || "U";
  $("profile-display-name").textContent = profileName;
  $("profile-display-email").textContent = user.email || "";
  $("profile-initials").textContent = initials;
  $("settings-name").value = user.user_metadata?.full_name || user.user_metadata?.name || "";
  $("settings-email").value = user.email || "";
  const preferenceKey = `auditflow-preferences-${user.id}`;
  let legacyPreferences = {};
  try { legacyPreferences = JSON.parse(localStorage.getItem(preferenceKey) || "{}"); } catch (_) {}
  let metadata = { ...(user.user_metadata || {}) };
  let preferences = {
    emailNotify: typeof metadata.email_reports === "boolean"
      ? metadata.email_reports
      : (typeof legacyPreferences.emailNotify === "boolean" ? legacyPreferences.emailNotify : true),
    weeklyNotify: typeof metadata.weekly_reports === "boolean"
      ? metadata.weekly_reports
      : (typeof legacyPreferences.weeklyNotify === "boolean" ? legacyPreferences.weeklyNotify : false)
  };
  $("email-notify").checked = preferences.emailNotify;
  $("weekly-notify").checked = preferences.weeklyNotify;

  // Migrate old browser-only choices to the signed-in account on first load.
  if (typeof metadata.email_reports !== "boolean" || typeof metadata.weekly_reports !== "boolean") {
    const migrated = await db.auth.updateUser({
      data: {
        ...metadata,
        email_reports: preferences.emailNotify,
        weekly_reports: preferences.weeklyNotify
      }
    });
    if (!migrated.error) {
      metadata = { ...metadata, email_reports: preferences.emailNotify, weekly_reports: preferences.weeklyNotify };
      try { localStorage.removeItem(preferenceKey); } catch (_) {}
    }
  }

  $("profile-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const save = $("save-profile");
    save.disabled = true;
    save.textContent = "Saving...";
    const newEmail = $("settings-email").value.trim();
    const newName = $("settings-name").value.trim();
    try {
      const updates = { data: { ...(user.user_metadata || {}), full_name: newName } };
      if (newEmail && newEmail !== user.email) updates.email = newEmail;
      const result = await db.auth.updateUser(updates);
      if (result.error) setNotice(notice, result.error.message, "error");
      else setNotice(notice, updates.email ? "Profile saved. Check your new email address for a confirmation link." : "Profile details saved.", "success");
    } catch (error) {
      setNotice(notice, error?.message || "Could not save profile details.", "error");
    } finally {
      save.disabled = false;
      save.textContent = "Save Changes";
    }
  });
  let preferencesSaving = false;
  const savePreferences = async () => {
    if (preferencesSaving) return;
    const previous = { ...preferences };
    const nextPreferences = {
      emailNotify: $("email-notify").checked,
      weeklyNotify: $("weekly-notify").checked
    };
    preferencesSaving = true;
    $("email-notify").disabled = true;
    $("weekly-notify").disabled = true;
    setNotice($("preference-message"), "Saving notification preferences to your account…", "info");
    try {
      const result = await db.auth.updateUser({
        data: {
          ...metadata,
          email_reports: nextPreferences.emailNotify,
          weekly_reports: nextPreferences.weeklyNotify
        }
      });
      if (result.error) throw result.error;
      metadata = {
        ...metadata,
        email_reports: nextPreferences.emailNotify,
        weekly_reports: nextPreferences.weeklyNotify
      };
      preferences = nextPreferences;
      try { localStorage.removeItem(preferenceKey); } catch (_) {}
      const weeklyNote = nextPreferences.weeklyNotify
        ? " Weekly summary preference is saved, but scheduled weekly delivery is not active yet."
        : "";
      setNotice(
        $("preference-message"),
        "Preferences saved to your WebVeriq account. Report-ready emails are " +
          (nextPreferences.emailNotify ? "enabled." : "disabled.") + weeklyNote,
        "success"
      );
    } catch (error) {
      preferences = previous;
      $("email-notify").checked = previous.emailNotify;
      $("weekly-notify").checked = previous.weeklyNotify;
      setNotice($("preference-message"), error?.message || "Could not save notification preferences.", "error");
    } finally {
      preferencesSaving = false;
      $("email-notify").disabled = false;
      $("weekly-notify").disabled = false;
    }
  };
  $("email-notify").addEventListener("change", savePreferences);
  $("weekly-notify").addEventListener("change", savePreferences);

  $("logout").addEventListener("click", async () => {
    const { error: signOutError } = await db.auth.signOut();
    if (signOutError) setNotice(notice, signOutError.message, "error");
    else location.href = "login.html";
  });
  $("delete-account").addEventListener("click", async () => {
    const button = $("delete-account");
    const message = $("danger-message");
    const confirmation = window.prompt(
      "This permanently deletes your WebVeriq account, audit history, reports, credits and account data. This cannot be undone.\n\nType DELETE MY ACCOUNT to confirm."
    );
    if (confirmation === null) return;
    if (confirmation !== "DELETE MY ACCOUNT") {
      setNotice(message, "Account deletion cancelled. The confirmation phrase did not match.", "info");
      return;
    }
    button.disabled = true;
    button.textContent = "Deleting account…";
    setNotice(message, "Verifying your session and deleting your account…", "info");
    try {
      const { data, error } = await db.functions.invoke("delete-account", {
        body: { confirmation: "DELETE MY ACCOUNT" }
      });
      if (error || data?.ok !== true) {
        let detail = data?.error || "Could not delete your account. Please retry or contact support.";
        try {
          const provider = await error?.context?.json?.();
          detail = provider?.error || detail;
        } catch (_) {}
        throw new Error(detail);
      }
      try { localStorage.removeItem(preferenceKey); } catch (_) {}
      setNotice(message, "Your account has been deleted. Redirecting to the homepage…", "success");
      await db.auth.signOut().catch(() => {});
      window.setTimeout(() => { location.replace("index.html?account=deleted"); }, 900);
    } catch (error) {
      console.error("Account deletion request failed:", error);
      setNotice(message, error?.message || "Could not delete your account. Please retry.", "error");
      button.disabled = false;
      button.textContent = "Delete Account";
    }
  });
}
document.addEventListener("DOMContentLoaded", () => {
  restoreRequestedFocus();
  setupHeaderControls();
  setupNavigationGroups();
  setupDashboardRouter();
  setupCreditsButton();
  setupAuditForm();
  setupSignup();
  setupSettings();
  loadDashboard();
  db?.auth.onAuthStateChange(() => { loadDashboard(); });
});
