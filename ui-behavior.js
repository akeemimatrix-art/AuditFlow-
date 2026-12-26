(() => {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const pressableSelector = "button:not(:disabled), a[href], [role='button'], .zip-upload-dropzone";
  let activePress = null;

  document.addEventListener("pointerdown", event => {
    const target = event.target?.closest?.(pressableSelector);
    if (!target || target.hasAttribute("disabled")) return;
    activePress?.removeAttribute("data-pressed");
    activePress = target;
    target.setAttribute("data-pressed", "true");
  }, { passive: true, capture: true });

  const releasePress = event => {
    const target = event.target?.closest?.(pressableSelector);
    if (target) target.removeAttribute("data-pressed");
    if (activePress && (!target || target === activePress)) {
      activePress.removeAttribute("data-pressed");
      activePress = null;
    }
  };
  ["pointerup", "pointercancel", "pointerleave", "click"].forEach(type =>
    document.addEventListener(type, releasePress, { passive: true, capture: true })
  );
  window.addEventListener("blur", () => {
    activePress?.removeAttribute("data-pressed");
    activePress = null;
  });

  const isField = element => element instanceof HTMLElement &&
    element.matches("input:not([type=hidden]), select, textarea, [contenteditable=true]");
  let focusTimer = 0;
  const revealFocusedField = () => {
    const field = document.activeElement;
    if (!isField(field)) return;
    window.clearTimeout(focusTimer);
    focusTimer = window.setTimeout(() => {
      const viewport = window.visualViewport;
      const visibleBottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
      const rect = field.getBoundingClientRect();
      if (rect.bottom > visibleBottom - 20 || rect.top < 16) {
        field.scrollIntoView({
          block: "center",
          behavior: reducedMotion.matches ? "auto" : "smooth"
        });
      }
    }, 180);
  };
  document.addEventListener("focusin", event => {
    if (isField(event.target)) revealFocusedField();
  });
  window.visualViewport?.addEventListener("resize", revealFocusedField);
  window.addEventListener("resize", revealFocusedField);
})();