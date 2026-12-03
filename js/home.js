(() => {
  "use strict";
  const code = new URLSearchParams(location.search).get("code");
  if (code) {
    const login = new URLSearchParams(location.search).get("login") === "1" ? "&login=1" : "";
    location.replace(`pages/pedidos/pedidos.html?code=${encodeURIComponent(code)}${login}`);
    return;
  }
  if (sessionStorage.getItem("kova_token")) {
    document.getElementById("homeMessage").textContent = "Consulte e acompanhe os pedidos disponíveis para sua conta.";
    const action = document.getElementById("homeAction");
    action.textContent = "Consultar pedidos";
    action.href = "pages/pedidos/pedidos.html";
    delete action.dataset.login;
  }
})();
