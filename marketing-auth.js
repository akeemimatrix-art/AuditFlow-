// Reflect the real Supabase session in the public homepage navigation.
(() => {
  const body = document.body;
  const setVisible = (selector, visible) => {
    document.querySelectorAll(selector).forEach(link => {
      link.hidden = !visible;
      link.style.display = visible ? "" : "none";
      link.setAttribute("aria-hidden", String(!visible));
    });
  };

  const render = user => {
    const signedIn = Boolean(user);
    setVisible("[data-auth-login]", !signedIn);
    setVisible("[data-auth-signup]", !signedIn);
    setVisible("[data-auth-dashboard]", signedIn);
    if (body) {
      body.dataset.authState = signedIn ? "signed-in" : "signed-out";
      body.classList.remove("marketing-auth-pending");
    }
  };

  const client = window.auditFlowSupabase;
  if (!client?.auth) {
    render(null);
    return;
  }

  client.auth.onAuthStateChange((event, session) => {
    if (session?.user) render(session.user);
    else if (event === "SIGNED_OUT") render(null);
  });

  (async () => {
    try {
      const { data, error } = await client.auth.getUser();
      if (error) throw error;
      render(data?.user || null);
    } catch (error) {
      console.warn("Homepage account status could not be verified:", error);
      render(null);
    }
  })();
})();
