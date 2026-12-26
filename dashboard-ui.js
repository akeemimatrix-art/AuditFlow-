// Small interaction layer for the redesigned AuditFlow dashboard.
(() => {
  const $ = id => document.getElementById(id);
  const modal = $("pricing-modal");
  const body = document.body;

  function openPricingModal() {
    if (!modal) return;
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    body.style.overflow = "hidden";
    window.dispatchEvent(new Event("auditflow:pricing-opened"));
    $("pricing-close")?.focus();
  }

  function closePricingModal() {
    if (!modal) return;
    modal.hidden = true;
    modal.setAttribute("aria-hidden", "true");
    body.style.overflow = "";
    $("add-credits")?.focus();
  }

  function setBillingCycle(cycle) {
    const annual = cycle === "annual";
    document.querySelectorAll("[data-billing-cycle]").forEach(button => {
      const active = button.dataset.billingCycle === cycle;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });

    $("free-plan-price").innerHTML = annual ? '$0<span>/year</span>' : '$0<span>/month</span>';
    $("free-plan-note").textContent = annual ? "Free forever · no annual charge" : "Free forever";
    $("plus-plan-price").innerHTML = annual ? '$205.20<span>/year</span>' : '$19<span>/month</span>';
    $("plus-plan-note").textContent = annual
      ? "$17.10/month equivalent · save $22.80/year"
      : "Billed monthly";
    $("pro-plan-price").innerHTML = annual ? '$529.20<span>/year</span>' : '$49<span>/month</span>';
    $("pro-plan-note").textContent = annual
      ? "$44.10/month equivalent · save $58.80/year"
      : "Billed monthly";
  }

  function switchAuditMode(mode) {
    document.querySelectorAll("[data-audit-mode]").forEach(button => {
      const active = button.dataset.auditMode === mode;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll("[data-audit-panel]").forEach(panel => {
      panel.hidden = panel.dataset.auditPanel !== mode;
    });
  }

  document.querySelectorAll("[data-audit-mode]").forEach(button => {
    button.addEventListener("click", () => switchAuditMode(button.dataset.auditMode));
  });

  document.querySelectorAll("[data-billing-cycle]").forEach(button => {
    button.addEventListener("click", () => setBillingCycle(button.dataset.billingCycle));
  });

  $("add-credits")?.addEventListener("click", openPricingModal);
  $("pricing-close")?.addEventListener("click", closePricingModal);
  modal?.addEventListener("click", event => {
    if (event.target === modal) closePricingModal();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && modal && !modal.hidden) closePricingModal();
  });

  window.AuditFlowUI = { openPricingModal, closePricingModal, switchAuditMode, setBillingCycle };
  setBillingCycle("monthly");
  switchAuditMode("codebase");
})();