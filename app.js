// AuditFlow AI frontend. The Supabase publishable key is safe for browser use.
const SUPABASE_URL = "https://ectjbtxbydmpxciqsfvy.supabase.co";
const SUPABASE_KEY = "sb_publishable_NmoeVzn-EFNxLzmZO4Xorg_QWzf2s8b";
const db = window.supabase?.createClient(SUPABASE_URL, SUPABASE_KEY);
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

function setupHeaderControls() {
  const toggle = $("menu-toggle");
  const drawer = $("site-drawer");
  const backdrop = $("drawer-backdrop");
  const close = $("drawer-close");
  const setDrawerOpen = (open) => {
    if (!toggle || !drawer || !backdrop) return;
    drawer.hidden = !open;
    backdrop.hidden = !open;
    drawer.setAttribute("aria-hidden", String(!open));
    toggle.setAttribute("aria-expanded", String(open));
    document.body.style.overflow = open ? "hidden" : "";
  };
  toggle?.addEventListener("click", () => setDrawerOpen(drawer.hidden));
  close?.addEventListener("click", () => setDrawerOpen(false));
  backdrop?.addEventListener("click", () => setDrawerOpen(false));
  drawer?.querySelectorAll("[data-drawer-link]").forEach((link) =>
    link.addEventListener("click", () => setDrawerOpen(false))
  );

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      setDrawerOpen(false);
      setMoreOpen(false);
    }
  });
}
function setupGlobalSearch() {
  const form = $("global-search-form");
  const input = $("global-search-input");
  const results = $("global-search-results");
  if (!form || !input || !results) return;

  const destinations = [
    { label: "Website audit", detail: "Run a website URL audit", terms: "website url performance seo audit", href: "index.html?focus=website#dashboard" },
    { label: "Codebase audit", detail: "Upload and scan a project ZIP", terms: "codebase zip source code file scan", href: "index.html?focus=code#dashboard" },
    { label: "Full reports", detail: "Open the report selector", terms: "full report unlock roadmap prompts", href: "index.html?focus=report#dashboard" },
    { label: "Audit history", detail: "Review previous audits", terms: "history recent previous completed", href: "index.html#history" },
    { label: "Subscription plans", detail: "Compare monthly and annual plans", terms: "plans pricing plus pro free yearly", href: "pricing.html" },
    { label: "Buy credits", detail: "Choose a one-time credit pack", terms: "credits payment checkout topup", href: "credits.html" },
    { label: "Documentation", detail: "Learn how AuditFlow works", terms: "help docs guide instructions", href: "index.html#docs" },
    { label: "Settings & API", detail: "Manage your account", terms: "settings profile account api preferences", href: "settings.html" },
    { label: "Log in / Sign up", detail: "Open your account", terms: "login sign up register", href: "signup.html?mode=login" }
  ];

  const close = () => {
    results.hidden = true;
    results.replaceChildren();
    input.setAttribute("aria-expanded", "false");
  };

  const navigate = item => {
    close();
    location.href = item.href;
  };

  const render = () => {
    const term = input.value.trim().toLowerCase();
    const matches = destinations.filter(item =>
      !term || (item.label + " " + item.detail + " " + item.terms).toLowerCase().includes(term)
    ).slice(0, 6);
    results.replaceChildren();
    if (!matches.length) {
      const empty = document.createElement("p");
      empty.className = "site-search-empty";
      empty.textContent = "No matching pages or tools.";
      results.appendChild(empty);
    } else {
      matches.forEach(item => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "site-search-result";
        button.setAttribute("role", "option");
        const title = document.createElement("strong");
        title.textContent = item.label;
        const detail = document.createElement("span");
        detail.textContent = item.detail;
        button.append(title, detail);
        button.addEventListener("click", () => navigate(item));
        results.appendChild(button);
      });
    }
    results.hidden = false;
    input.setAttribute("aria-expanded", "true");
  };

  input.addEventListener("focus", render);
  input.addEventListener("input", render);
  form.addEventListener("submit", event => {
    event.preventDefault();
    const term = input.value.trim().toLowerCase();
    const match = destinations.find(item =>
      (item.label + " " + item.detail + " " + item.terms).toLowerCase().includes(term)
    );
    if (match) navigate(match);
    else render();
  });
  document.addEventListener("click", event => {
    if (!form.contains(event.target)) close();
  });
  input.addEventListener("keydown", event => {
    if (event.key === "Escape") { close(); input.blur(); }
    if (event.key === "ArrowDown") {
      const first = results.querySelector("button");
      if (first) { event.preventDefault(); first.focus(); }
    }
  });
  form.addEventListener("keydown", event => {
    if (event.key === "/" && document.activeElement !== input) {
      event.preventDefault(); input.focus();
    }
  });
  document.addEventListener("keydown", event => {
    if (event.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) {
      event.preventDefault(); input.focus();
    }
  });
}

function restoreRequestedFocus() {
  const request = new URLSearchParams(location.search).get("focus");
  const targetId = { website: "audit-form", code: "code-form", report: "report-pick" }[request];
  if (!targetId) return;
  window.setTimeout(() => {
    const target = $(targetId);
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    if (request === "website") $("audit-url")?.focus({ preventScroll: true });
    if (request === "code") $("code-zip")?.focus({ preventScroll: true });
    if (request === "report") target.focus({ preventScroll: true });
    const url = new URL(location.href);
    url.searchParams.delete("focus");
    history.replaceState({}, "", url);
  }, 180);
}

function setupDashboardQuickTools() {
  $("quick-search")?.addEventListener("click", () => {
    const field = $("audit-url");
    if (!field) return;
    field.focus();
    field.scrollIntoView({ block: "center" });
  });
  $("quick-info")?.addEventListener("click", () => {
    const notice = $("credits-message");
    setNotice(notice, "AuditFlow AI helps you analyze websites, codebases, and competitors.", "info");
    notice?.scrollIntoView({ block: "nearest" });
  });
}
function setupDashboardRouter() {
  const sections = ["dashboard", "history", "docs"];
  if (!sections.some((id) => $(id))) return;
  const route = () => {
    const page = sections.includes(location.hash.slice(1)) ? location.hash.slice(1) : "dashboard";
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
    $("total-audits") && ($("total-audits").textContent = "0");
    $("average-score") && ($("average-score").textContent = "—");
    renderRecentAudits([]);
    renderHistoryAudits([]);
    return;
  }
  const { data: profile } = await db.from("profiles").select("credits").eq("id", user.id).maybeSingle();
  if (profile && $("credits")) $("credits").textContent = `${profile.credits} Credits`;

  const [countResult, auditsResult] = await Promise.all([
    db.from("audit_jobs").select("id", { count: "exact", head: true }).eq("user_id", user.id).neq("status", "failed"),
    db.from("audit_jobs").select("url,created_at,preview,status").eq("user_id", user.id).neq("status", "failed").order("created_at", { ascending: false }).limit(100)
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
function renderHistoryAudits(audits) {
  const target = $("history-audits");
  if (!target) return;
  if (!audits.length) {
    target.innerHTML = '<div class="card empty-state">No saved audits yet. Run an audit from the Dashboard to see it here.</div>';
    return;
  }
  target.innerHTML = audits.map((audit) => {
    const score = Number.isFinite(Number(audit.preview?.overall)) ? Number(audit.preview.overall) : null;
    const date = audit.created_at ? new Date(audit.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—";
    return `<article class="card audit-row"><div class="audit-main"><div class="audit-url">${escapeHtml(audit.url || "Website audit")}</div><div class="audit-meta">${date}</div></div><div class="audit-right">${score === null ? '<span class="pill">In progress</span>' : `<span class="score ${scoreClass(score)}">Score: ${score}/100</span>`}</div></article>`;
  }).join("");
}
function renderRecentAudits(audits) {
  const target = $("recent-audits");
  if (!target) return;
  if (audits.length) {
    target.innerHTML = audits.map((audit) => {
      const score = Number.isFinite(Number(audit.preview?.overall)) ? Number(audit.preview.overall) : null;
      const date = audit.created_at ? new Date(audit.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—";
      const url = escapeHtml(audit.url || "Website audit");
      return `<article class="card audit-row">
        <div class="audit-main"><div class="audit-url">${url}</div><div class="audit-meta">${date}</div></div>
        <div class="audit-right">${score === null ? '<span class="pill">In progress</span>' : `<span class="score ${scoreClass(score)}">Score: ${score}/100</span>`}
          <a class="text-link" href="#history" data-report-link>View Report</a>
        </div>
      </article>`;
    }).join("");
    target.querySelectorAll("[data-report-link]").forEach((link) => link.addEventListener("click", (event) => {
      event.preventDefault();
      location.hash = "history";
    }));
    return;
  }
  target.innerHTML = `
    <article class="card audit-row">
      <div class="audit-main"><div class="audit-url">example.com</div><div class="audit-meta">Sample audit · 2 hours ago</div></div>
      <div class="audit-right"><span class="sample-tag">Sample</span><span class="score score-good">Score: 92/100</span><a class="text-link" href="#history">View Report</a></div>
    </article>
    <article class="card audit-row">
      <div class="audit-main"><div class="audit-url">myportfolio.io</div><div class="audit-meta">Sample audit · Yesterday</div></div>
      <div class="audit-right"><span class="sample-tag">Sample</span><span class="score score-mid">Score: 78/100</span><a class="text-link" href="#history">View Report</a></div>
    </article>`;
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
      setNotice(notice, "Audit completed successfully.", "success");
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
  const unlockMarkup = data?.job_id
    ? `<div class="full-report-cta"><div><strong>Want the full report?</strong><p>Unlock the AI-written summary and prioritized action plan for 1 credit.</p></div><button class="btn btn-primary" id="unlock-report" type="button" data-job-id="${escapeHtml(data.job_id)}">Unlock full report · 1 credit</button></div>`
    : `<p class="notice">This preview could not be linked to a report. Please run the audit again.</p>`;
  target.innerHTML = `<div class="card page-panel">
    <p class="eyebrow">Audit preview</p>
    <h2>Overall score: ${escapeHtml(data?.overall ?? "—")}/100</h2>
    <p style="margin:8px 0 14px">${escapeHtml(data?.total ?? 0)} issues found.</p>
    <h3>Audit scores</h3>${scoreMarkup}
    <h3 style="margin-top:16px">Top findings</h3>${findings || "<p>No findings were returned.</p>"}
    ${unlockMarkup}
  </div>`;
  $("unlock-report")?.addEventListener("click", (event) => {
    const button = event.currentTarget;
    unlockAuditReport(button.dataset.jobId, button);
  });
  target.scrollIntoView({ block: "start" });
}
async function unlockAuditReport(jobId, button) {
  const notice = $("audit-message");
  if (!jobId || !db) return setNotice(notice, "The report could not be identified. Run the audit again.", "error");
  button.disabled = true;
  button.textContent = "Generating full report...";
  setNotice(notice, "Unlocking your report. One credit is reserved; it is automatically returned if generation fails.", "info");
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
    setNotice(notice, "Full report unlocked. One credit was used.", "success");
    await loadDashboard();
  } catch (error) {
    setNotice(notice, error?.message || "The full report could not be generated.", "error");
    button.disabled = false;
    button.textContent = "Try unlocking again · 1 credit";
  }
}
function renderFullAuditReport(report) {
  const target = $("audit-result");
  if (!target) return;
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
    <div class="full-report-summary"><h3>Executive summary</h3><p>${escapeHtml(report.summary)}</p></div>
    <h3 class="report-roadmap-title">Prioritized action plan</h3>
    <div class="report-roadmap">${roadmap || "<p>No roadmap items were returned.</p>"}</div>
  </div>`;
  target.scrollIntoView({ block: "start" });
}
function setupCreditsButton() {
  $("add-credits")?.addEventListener("click", () => {
    setNotice($("credits-message"), "Payments aren’t connected yet.", "info");
  });
}
async function setupSignup() {
  const form = $("auth-form");
  if (!form || !db) {
    if (form) setNotice($("auth-message"), "The sign-in service could not be loaded. Refresh and try again.", "error");
    return;
  }
  const params = new URLSearchParams(location.search);
  let mode = params.get("mode") === "login" ? "login" : "signup";
  const title = $("auth-title");
  const subtitle = $("auth-subtitle");
  const submit = $("auth-submit");
  const fullname = $("fullname-field");
  const confirm = $("confirm-field");
  const fullnameInput = $("full-name");
  const confirmInput = $("confirm-password");
  const modeLink = $("mode-link");
  const updateMode = () => {
    const login = mode === "login";
    title.textContent = login ? "Log in to AuditFlow AI" : "Create your AuditFlow AI account";
    subtitle.textContent = login ? "Welcome back. Log in to continue." : "Analyze websites, codebases, and local businesses.";
    submit.textContent = login ? "Log In" : "Sign Up";
    fullname.hidden = login;
    confirm.hidden = login;
    fullnameInput.required = !login;
    confirmInput.required = !login;
     $("mode-prompt").textContent = login ? "Don’t have an account?" : "Already have an account?";
    modeLink.textContent = login ? "Sign up" : "Log in";
    modeLink.href = login ? "signup.html" : "signup.html?mode=login";
    setNotice($("auth-message"), "");
  };
  updateMode();
  modeLink.addEventListener("click", (event) => {
    event.preventDefault();
    mode = mode === "login" ? "signup" : "login";
    history.replaceState({}, "", mode === "login" ? "signup.html?mode=login" : "signup.html");
    updateMode();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = $("auth-email").value.trim();
    const password = $("password").value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setNotice($("auth-message"), "Enter a valid email address.", "error");
    if (password.length < 8) return setNotice($("auth-message"), "Password must be at least 8 characters.", "error");
    if (mode === "signup" && password !== confirmInput.value) return setNotice($("auth-message"), "Passwords do not match.", "error");
    submit.disabled = true;
    submit.textContent = mode === "login" ? "Logging In..." : "Creating Account...";
    try {
      let result;
      if (mode === "login") {
        result = await db.auth.signInWithPassword({ email, password });
      } else {
        result = await db.auth.signUp({
          email, password,
          options: { data: { full_name: fullnameInput.value.trim() }, emailRedirectTo: new URL("index.html", location.href).href }
        });
      }
      if (result.error) return setNotice($("auth-message"), result.error.message, "error");
      if (mode === "signup" && !result.data.session) {
        setNotice($("auth-message"), "Account created. Check your email to confirm your address, then log in.", "success");
      } else {
        location.href = "index.html";
      }
    } catch (error) {
      setNotice($("auth-message"), error?.message || "Unable to complete the request.", "error");
    } finally {
      submit.disabled = false;
      submit.textContent = mode === "login" ? "Log In" : "Sign Up";
    }
  });
  $("google-signin")?.addEventListener("click", async () => {
    setNotice($("auth-message"), "Connecting to Google...", "info");
    const { error } = await db.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: new URL("index.html", location.href).href }
    });
    if (error) setNotice($("auth-message"), error.message, "error");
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
  $("settings-name").value = user.user_metadata?.full_name || user.user_metadata?.name || "";
  $("settings-email").value = user.email || "";
  const preferenceKey = `auditflow-preferences-${user.id}`;
  let preferences = {};
  try { preferences = JSON.parse(localStorage.getItem(preferenceKey) || "{}"); } catch (_) {}
  $("email-notify").checked = preferences.emailNotify ?? true;
  $("weekly-notify").checked = preferences.weeklyNotify ?? false;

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
  const savePreferences = () => {
    preferences = { emailNotify: $("email-notify").checked, weeklyNotify: $("weekly-notify").checked };
    localStorage.setItem(preferenceKey, JSON.stringify(preferences));
    setNotice($("preference-message"), "Preferences saved in this browser.", "success");
  };
  $("email-notify").addEventListener("change", savePreferences);
  $("weekly-notify").addEventListener("change", savePreferences);

  const keyBox = $("api-key");
  const keyStorage = `auditflow-demo-key-${user.id}`;
  let key = sessionStorage.getItem(keyStorage) || "";
  const showKey = () => { keyBox.value = key || "No demo key generated"; };
  showKey();
  $("generate-key").addEventListener("click", () => {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    key = "af_demo_" + Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    sessionStorage.setItem(keyStorage, key);
    showKey();
    setNotice($("key-message"), "A temporary demo key was generated in this browser. It is not active for API requests yet.", "info");
  });
  $("copy-key").addEventListener("click", async () => {
    if (!key) return setNotice($("key-message"), "Generate a demo key before copying it.", "error");
    try {
      await navigator.clipboard.writeText(key);
      setNotice($("key-message"), "Demo key copied.", "success");
    } catch (_) {
      keyBox.value = key;
      keyBox.select();
      setNotice($("key-message"), "Select and copy the key shown above.", "info");
    }
  });
  $("logout").addEventListener("click", async () => {
    const { error: signOutError } = await db.auth.signOut();
    if (signOutError) setNotice(notice, signOutError.message, "error");
    else location.href = "signup.html?mode=login";
  });
  $("delete-account").addEventListener("click", () => {
    setNotice($("danger-message"), "Secure account deletion is not enabled yet. This button has not deleted your account.", "error");
  });
}
document.addEventListener("DOMContentLoaded", () => {
  setupGlobalSearch();
  restoreRequestedFocus();
  setupHeaderControls();
  setupDashboardQuickTools();
  setupDashboardRouter();
  setupCreditsButton();
  setupAuditForm();
  setupSignup();
  setupSettings();
  loadDashboard();
  db?.auth.onAuthStateChange(() => { loadDashboard(); });
});
