// One Supabase browser client for every AuditFlow page and feature module.
(() => {
  // Keep every AuditFlow page on one origin so browser auth storage is shared.
  const canonicalHost = "auditflow-ntx3.onrender.com";
  if (location.hostname === "auditflow-ai-u14r.onrender.com") {
    location.replace(`https://${canonicalHost}${location.pathname}${location.search}${location.hash}`);
    return;
  }
  if (window.auditFlowSupabase) return;
  const library = window.supabase;
  if (!library?.createClient) {
    console.error("AuditFlow: Supabase JS did not load.");
    return;
  }
  window.auditFlowSupabase = library.createClient(
    "https://ectjbtxbydmpxciqsfvy.supabase.co",
    "sb_publishable_NmoeVzn-EFNxLzmZO4Xorg_QWzf2s8b"
  );
})();