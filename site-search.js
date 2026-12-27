(() => {
  const form = document.getElementById("global-search-form");
  const input = document.getElementById("global-search-input");
  const results = document.getElementById("global-search-results");
  if (!form || !input || !results) return;

  const destinations = [
    { label: "Explore", detail: "Choose an audit tool", terms: "explore website codebase tools start", href: "portal.html#explore" },
    { label: "Website audit", detail: "Run a website URL audit", terms: "website url performance seo audit", href: "portal.html?focus=website#explore" },
    { label: "Codebase audit", detail: "Upload and scan a project ZIP", terms: "codebase zip source code file scan", href: "portal.html?focus=code#explore" },
    { label: "Templates Studio", detail: "Upload ZIPs and preview project styles", terms: "templates restyle themes zip project", href: "templates.html" },
    { label: "Full reports", detail: "Choose and unlock a report", terms: "full report unlock roadmap prompts", href: "portal.html?focus=report#dashboard" },
    { label: "Audit history", detail: "Review previous audits", terms: "history recent previous completed", href: "portal.html#history" },
    { label: "Subscription plans", detail: "Compare monthly and yearly plans", terms: "plans pricing plus pro free yearly", href: "pricing.html" },
    { label: "Buy credits", detail: "Choose a one-time credit pack", terms: "credits payment checkout top up", href: "credits.html" },
    { label: "Documentation", detail: "Learn how AuditFlow works", terms: "help docs guide instructions", href: "portal.html#docs" },
    { label: "Settings and API", detail: "Manage your account and preferences", terms: "settings profile account api preferences", href: "settings.html" },
    { label: "Log in", detail: "Sign in to your account", terms: "login sign up register", href: "login.html" }
  ];

  const close = () => {
    results.hidden = true;
    results.replaceChildren();
    input.setAttribute("aria-expanded", "false");
  };
  const go = item => {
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
        button.setAttribute("aria-selected", "false");
        const title = document.createElement("strong");
        title.textContent = item.label;
        const detail = document.createElement("span");
        detail.textContent = item.detail;
        button.append(title, detail);
        button.addEventListener("click", () => go(item));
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
    const matches = destinations.filter(item =>
      (item.label + " " + item.detail + " " + item.terms).toLowerCase().includes(term)
    );
    if (matches.length === 1) go(matches[0]);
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
  results.addEventListener("keydown", event => {
    const items = [...results.querySelectorAll("button")];
    const i = items.indexOf(document.activeElement);
    if (event.key === "ArrowDown" && items[i + 1]) { event.preventDefault(); items[i + 1].focus(); }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (i > 0) items[i - 1].focus(); else input.focus();
    }
    if (event.key === "Escape") { close(); input.focus(); }
  });
  document.addEventListener("keydown", event => {
    const tag = document.activeElement?.tagName || "";
    const typing = /INPUT|TEXTAREA|SELECT/.test(tag) || document.activeElement?.isContentEditable;
    const commandShortcut = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";
    const slashShortcut = event.key === "/" && !event.metaKey && !event.ctrlKey && !typing;
    if (commandShortcut || slashShortcut) {
      event.preventDefault();
      input.focus();
      input.select();
    }
  });
})();