(() => {
  const client = window.auditFlowSupabase || null;
  const $ = id => document.getElementById(id);
  if (!client || !$("developer-api-key-list")) return;

  const message = (text, type = "info") => {
    const node = $("developer-api-message");
    node.textContent = text || "";
    node.className = text ? "notice notice-" + type : "notice";
  };
  const call = async body => {
    const { data, error } = await client.functions.invoke("developer-api-keys", { body });
    if (error) {
      let detail = "";
      try { detail = (await error.context?.json?.())?.error || ""; } catch (_) {}
      throw new Error(detail || error.message || "Developer API key request failed.");
    }
    if (data?.error) throw new Error(data.error);
    return data;
  };
  const dateLabel = value => value ? new Date(value).toLocaleString() : "Never";
  const renderKeys = keys => {
    const host = $("developer-api-key-list");
    host.replaceChildren();
    if (!keys.length) {
      const empty = document.createElement("p");
      empty.className = "key-note";
      empty.textContent = "No Developer API keys have been generated.";
      host.append(empty);
      return;
    }
    keys.forEach(key => {
      const row = document.createElement("article");
      row.className = "developer-api-key-row";
      const details = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = key.name || "Developer key";
      const prefix = document.createElement("code");
      prefix.textContent = key.key_prefix + "…";
      const meta = document.createElement("p");
      meta.className = "key-note";
      meta.textContent = key.revoked_at
        ? "Revoked " + dateLabel(key.revoked_at)
        : "Created " + dateLabel(key.created_at) + " · Last used " + dateLabel(key.last_used_at)
          + " · " + (key.usage_date === new Date().toISOString().slice(0, 10) ? key.requests_today : 0) + "/120 requests today";
      details.append(title, prefix, meta);
      row.append(details);
      if (!key.revoked_at) {
        const revoke = document.createElement("button");
        revoke.type = "button";
        revoke.className = "btn btn-secondary";
        revoke.textContent = "Revoke";
        revoke.addEventListener("click", async () => {
          if (!confirm("Revoke this API key? Any application using it will stop working immediately.")) return;
          revoke.disabled = true;
          try {
            await call({ action: "revoke", id: key.id });
            message("API key revoked.", "success");
            await load();
          } catch (error) {
            message(error.message, "error");
            revoke.disabled = false;
          }
        });
        row.append(revoke);
      }
      host.append(row);
    });
  };
  const load = async () => {
    $("api-access-status").textContent = "Checking Developer API access…";
    try {
      const data = await call({ action: "list" });
      const active = Boolean(data.access_active);
      $("api-access-status").textContent = active
        ? "Developer API access active until " + dateLabel(data.access_expires_at)
        : "No active Developer API access. Activate Plus/Pro or purchase a prepaid pass.";
      $("create-developer-api-key").disabled = !active;
      $("developer-api-purchase-links").hidden = active;
      renderKeys(data.keys || []);
    } catch (error) {
      $("api-access-status").textContent = "Could not verify Developer API access.";
      $("create-developer-api-key").disabled = true;
      message(error.message, "error");
    }
  };

  $("create-developer-api-key").addEventListener("click", async () => {
    const button = $("create-developer-api-key");
    button.disabled = true;
    message("Generating a secure key…");
    try {
      const data = await call({
        action: "create",
        name: $("developer-api-key-name").value.trim() || "My application"
      });
      $("developer-api-key-value").value = data.key;
      $("developer-api-reveal").hidden = false;
      message("Key created. Copy it now; AuditFlow stores only its hash and cannot show it again.", "success");
      await load();
    } catch (error) {
      message(error.message, "error");
    } finally {
      button.disabled = false;
      await load();
    }
  });

  $("copy-developer-api-key").addEventListener("click", async () => {
    const value = $("developer-api-key-value").value;
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      message("Developer API key copied.", "success");
    } catch (_) {
      $("developer-api-key-value").type = "text";
      $("developer-api-key-value").select();
      message("Select and copy the key shown above.", "info");
    }
  });

  load();
  client.auth.onAuthStateChange(() => load());
})();