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
    $("plus-note").textContent = yearly ? "$17.10/month equivalent · save 10%" : "Billed monthly";
    $("pro-note").textContent = yearly ? "$44.10/month equivalent · save 10%" : "Billed monthly";
  };
  document.querySelectorAll("[data-cycle]").forEach(button =>
    button.addEventListener("click", () => setCycle(button.dataset.cycle)));
  setCycle("monthly");
})();