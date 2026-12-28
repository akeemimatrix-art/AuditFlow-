(() => {
  const $ = id => document.getElementById(id);
  let selectedCycle = "monthly";
  const setCycle = cycle => {
    const yearly = cycle === "yearly";
    selectedCycle = yearly ? "yearly" : "monthly";
    document.querySelectorAll("[data-cycle]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.cycle === selectedCycle));
    });
    const prices = yearly
      ? { free: "$0", plus: "$205.20", pro: "$529.20", period: "/year" }
      : { free: "$0", plus: "$19", pro: "$49", period: "/month" };
    $("free-price").textContent = prices.free;
    $("plus-price").textContent = prices.plus;
    $("pro-price").textContent = prices.pro;
    ["free", "plus", "pro"].forEach(name => $(name + "-period").textContent = prices.period);
    $("free-note").textContent = "Free forever";
    $("plus-note").textContent = yearly
      ? "Prepaid for 1 year · $17.10/month equivalent · save 10% · no auto-renew"
      : "Prepaid for 1 month · no auto-renew";
    $("pro-note").textContent = yearly
      ? "Prepaid for 1 year · $44.10/month equivalent · save 10% · no auto-renew"
      : "Prepaid for 1 month · no auto-renew";
    document.querySelectorAll("[data-choose-plan]").forEach(link => {
      const target = new URL("credits.html", location.href);
      target.searchParams.set("purchase", "plan");
      target.searchParams.set("plan", link.dataset.choosePlan);
      target.searchParams.set("cycle", selectedCycle);
      link.href = target.pathname.split("/").pop() + target.search;
    });
  };
  document.querySelectorAll("[data-cycle]").forEach(button =>
    button.addEventListener("click", () => setCycle(button.dataset.cycle)));
  setCycle("monthly");
})();
