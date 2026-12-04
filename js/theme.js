(() => {
  "use strict";
  const key = "kova_theme";
  const root = document.documentElement;
  root.dataset.theme = localStorage.getItem(key) === "dark" ? "dark" : "light";
  const initialize = () => {
    const nav = document.querySelector(".main-nav");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "nav-link nav-utility theme-toggle theme-switch";
    const render = () => {
      const dark = root.dataset.theme === "dark";
      button.innerHTML = dark
        ? '<svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42m0-14.14-1.42 1.42M6.35 17.65l-1.42 1.42"/></svg>'
        : '<svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z"/></svg>';
      button.setAttribute("aria-label", "Modo escuro");
      button.setAttribute("aria-pressed", String(dark));
      button.title = dark ? "Ativar modo claro" : "Ativar modo escuro";
    };
    button.addEventListener("click", () => {
      root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
      localStorage.setItem(key, root.dataset.theme);
      render();
    });
    nav.appendChild(button);
    render();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize);
  else initialize();
})();
