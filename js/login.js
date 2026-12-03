(() => {
  "use strict";
  const form = document.getElementById("loginForm");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button");
    const error = document.getElementById("loginError");
    button.disabled = true;
    error.textContent = "";
    try {
      const result = await window.OrderData.request("/api/login", {
        method: "POST",
        body: JSON.stringify({ username: document.getElementById("username").value, password: document.getElementById("password").value })
      });
      sessionStorage.setItem("kova_token", result.token);
      sessionStorage.setItem("kova_user", result.username);
      sessionStorage.setItem("kova_role", result.role);
      const next = new URLSearchParams(location.search).get("next") || "index.html";
      location.href = /^(?:index|criar|pedido)\.html(?:\?(?:id=PED-\d{6,}|code=[a-f0-9]{16}))?$/i.test(next) ? next : "index.html";
    } catch (failure) {
      error.textContent = failure.message;
      button.disabled = false;
    }
  });
})();
