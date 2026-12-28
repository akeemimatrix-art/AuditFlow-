// Route guard for app actions. Public marketing and authentication pages do not load this file.
(() => {
  const html = document.documentElement;
  html.classList.add("auditflow-auth-checking");
  const style = document.createElement("style");
  style.textContent = "html.auditflow-auth-checking body{visibility:hidden!important}";
  document.head.appendChild(style);

  const page = location.pathname.split("/").pop() || "portal.html";
  const next = page + location.search + location.hash;
  const redirectToSignup = () => {
    location.replace("signup.html?next=" + encodeURIComponent(next));
  };

  (async () => {
    const client = window.auditFlowSupabase;
    if (!client?.auth) {
      redirectToSignup();
      return;
    }
    try {
      const { data, error } = await client.auth.getUser();
      if (error || !data?.user) {
        redirectToSignup();
        return;
      }
      html.classList.remove("auditflow-auth-checking");
    } catch (error) {
      console.error("Could not verify AuditFlow account", error);
      redirectToSignup();
    }
  })();
})();
