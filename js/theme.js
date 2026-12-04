(() => {
  "use strict";
  const key = "kova_theme";
  const root = document.documentElement;
  root.dataset.theme = localStorage.getItem(key) === "dark" ? "dark" : "light";
  const initialize = () => {
    const nav = document.querySelector(".main-nav");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "nav-link nav-utility theme-toggle";
    const render = () => {
      const dark = root.dataset.theme === "dark";
      button.textContent = dark ? "☀ Modo claro" : "☾ Modo escuro";
      button.setAttribute("aria-pressed", String(dark));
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
