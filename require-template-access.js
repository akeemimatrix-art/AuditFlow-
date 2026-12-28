// Require both an account and a qualifying paid entitlement for Templates Studio.
(() => {
  const html = document.documentElement;
  html.classList.add("auditflow-template-checking");
  const visibilityStyle = document.createElement("style");
  visibilityStyle.textContent = "html.auditflow-template-checking body{visibility:hidden!important}";
  document.head.appendChild(visibilityStyle);

  const reveal = () => html.classList.remove("auditflow-template-checking");
  const showGate = (title, description, actions) => {
    document.body.innerHTML = `
      <main class="template-access-gate">
        <section class="template-access-card" aria-labelledby="template-access-title">
          <span class="templates-kicker">AUDITFLOW AI · TEMPLATES STUDIO</span>
          <h1 id="template-access-title">${title}</h1>
          <p>${description}</p>
          <p class="template-access-rule">A confirmed credit purchase or an active Plus or Pro subscription unlocks Templates Studio.</p>
          <div class="template-access-actions">${actions}</div>
          <a class="template-access-home" href="index.html">Back to AuditFlow home</a>
        </section>
      </main>`;
    reveal();
  };

  const client = window.auditFlowSupabase;
  if (!client?.auth) {
    showGate("Account service unavailable", "AuditFlow could not load the secure account service. Refresh the page and try again.", '<button class="btn btn-primary" type="button" id="template-access-retry">Retry</button>');
    document.getElementById("template-access-retry")?.addEventListener("click", () => location.reload());
    return;
  }

  (async () => {
    try {
      const { data: authData, error: authError } = await client.auth.getUser();
      const user = authData?.user;
      if (authError || !user) {
        const next = "templates.html";
        location.replace("signup.html?next=" + encodeURIComponent(next));
        return;
      }

      const [profileResult, purchaseResult] = await Promise.all([
        client.from("profiles")
          .select("plan,plan_until")
          .eq("id", user.id)
          .maybeSingle(),
        client.from("credit_ledger")
          .select("id")
          .eq("user_id", user.id)
          .eq("reason", "purchase")
          .gt("delta", 0)
          .limit(1)
      ]);

      if (profileResult.error || purchaseResult.error) {
        console.error("Templates entitlement lookup failed:", profileResult.error || purchaseResult.error);
        showGate(
          "We couldn't verify your access",
          "Your account is signed in, but AuditFlow could not confirm its purchase or subscription status. Please retry.",
          '<button class="btn btn-primary" type="button" id="template-access-retry">Retry verification</button>'
        );
        document.getElementById("template-access-retry")?.addEventListener("click", () => location.reload());
        return;
      }

      const profile = profileResult.data;
      const plan = String(profile?.plan || "free").toLowerCase();
      const planExpiry = profile?.plan_until ? new Date(profile.plan_until).getTime() : 0;
      const activePlan = ["plus", "pro"].includes(plan) && planExpiry > Date.now();
      const paidCreditPurchase = (purchaseResult.data || []).length > 0;
      const isAdmin = user.app_metadata?.role === "admin";

      if (isAdmin || activePlan || paidCreditPurchase) {
        reveal();
        return;
      }

      showGate(
        "Unlock Templates Studio",
        "Templates Studio is a paid workspace. Buy an AuditFlow credit pack or activate Plus or Pro to unlock the guided project, design and prompt workflow.",
        '<a class="btn btn-primary" href="credits.html">Buy credits</a><a class="btn btn-secondary" href="pricing.html">View Plus and Pro</a>'
      );
    } catch (error) {
      console.error("Templates access verification failed:", error);
      showGate(
        "We couldn't verify your access",
        "There was a problem checking your account. Refresh the page and try again.",
        '<button class="btn btn-primary" type="button" id="template-access-retry">Retry verification</button>'
      );
      document.getElementById("template-access-retry")?.addEventListener("click", () => location.reload());
    }
  })();
})();
