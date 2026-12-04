(() => {
  "use strict";

  const bar = document.querySelector(".topbar");
  if (!bar) return;

  const spacer = document.createElement("div");
  spacer.hidden = true;
  spacer.setAttribute("aria-hidden", "true");
  bar.before(spacer);

  const tab = document.createElement("div");
  tab.className = "back-to-top-tab";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn-primary back-to-top";
  button.textContent = "Voltar ao topo";
  button.tabIndex = -1;
  tab.appendChild(button);
  bar.appendChild(tab);

  let height = 0;
  let fixed = false;
  const update = () => {
    const shouldFix = window.scrollY >= Math.max(1, height - 12);
    if (shouldFix === fixed) return;
    fixed = shouldFix;
    spacer.hidden = !fixed;
    bar.classList.toggle("topbar-fixed", fixed);
    button.tabIndex = fixed ? 0 : -1;
  };
  const measure = () => {
    bar.classList.remove("topbar-fixed");
    spacer.hidden = true;
    height = bar.offsetHeight;
    spacer.style.height = `${height}px`;
    fixed = false;
    button.tabIndex = -1;
    update();
  };

  button.addEventListener("click", () => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
  });
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", measure);
  new MutationObserver(measure).observe(bar.querySelector(".main-nav"), {
    childList: true, subtree: true, attributes: true, characterData: true
  });
  measure();
})();
