// One Supabase browser client for every AuditFlow page and feature module.
(() => {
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