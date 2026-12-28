(() => {
  const $ = id => document.getElementById(id);
  const setCycle = cycle => {
    const yearly = cycle === "yearly";
    document.querySelectorAll("[data-cycle]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.cycle === cycle));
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
      ? "Planned · $17.10/month equivalent · save 10% · checkout not active"
      : "Planned · checkout not active";
    $("pro-note").textContent = yearly
      ? "Planned · $44.10/month equivalent · save 10% · checkout not active"
      : "Planned · checkout not active";
  };
  document.querySelectorAll("[data-cycle]").forEach(button =>
    button.addEventListener("click", () => setCycle(button.dataset.cycle)));
  setCycle("monthly");
})();