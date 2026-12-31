// Route guard for protected app pages.
// Wait for Supabase to finish restoring a browser session before redirecting.
(() => {
  const html = document.documentElement;
  html.classList.add("auditflow-auth-checking");
  const style = document.createElement("style");
  style.textContent = "html.auditflow-auth-checking body{visibility:hidden!important}";
  document.head.appendChild(style);

  const currentUrl = new URL(location.href);
  const page = currentUrl.pathname.split("/").pop() || "portal.html";
  const search = new URLSearchParams(currentUrl.search);
  const hash = new URLSearchParams(currentUrl.hash.replace(/^#/, ""));
  const authErrorKeys = ["error", "error_code", "error_description"];
  const hasOAuthError = authErrorKeys.some(key => search.has(key) || hash.has(key));

  // Do not carry failed OAuth callback parameters into the next page.
  [...authErrorKeys, "sb", "code", "state", "access_token", "refresh_token", "token_type", "expires_in"]
    .forEach(key => {
      search.delete(key);
      hash.delete(key);
    });

  const next = page +
    (search.toString() ? "?" + search.toString() : "") +
    (hash.toString() ? "#" + hash.toString() : "");

  const redirectToSignup = () => {
    const target = new URL("signup.html", location.href);
    target.searchParams.set("next", next);
    if (hasOAuthError) target.searchParams.set("oauth_error", "google");
    location.replace(target.href);
  };

  const waitForInitialSession = auth => new Promise(resolve => {
    let finished = false;
    let subscription = null;
    const finish = session => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timeout);
      subscription?.unsubscribe();
      resolve(session || null);
    };
    const timeout = window.setTimeout(() => finish(null), 7000);
    const registration = auth.onAuthStateChange((event, session) => {
      // Supabase emits INITIAL_SESSION after it has restored local storage
      // or processed the OAuth return URL.
      if (event === "INITIAL_SESSION") finish(session);
    });
    subscription = registration?.data?.subscription || null;
    if (finished) subscription?.unsubscribe();
  });

  (async () => {
    const client = window.auditFlowSupabase;
    if (!client?.auth) {
      redirectToSignup();
      return;
    }

    try {
      // A successful OAuth return may still be restoring the browser session.
      await waitForInitialSession(client.auth);
      const { data, error } = await client.auth.getUser();
      if (error || !data?.user) {
        // When the callback failed, carry a safe marker to the auth page so
        // the user sees why they returned instead of a blank create-account form.
        redirectToSignup();
        return;
      }
      html.classList.remove("auditflow-auth-checking");
    } catch (error) {
      console.error("Could not verify WebVeriq account", error);
      redirectToSignup();
    }
  })();
})();
