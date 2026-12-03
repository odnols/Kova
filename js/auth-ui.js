(() => {
  "use strict";
  const button = document.getElementById("authButton");
  const render = () => {
    const username = sessionStorage.getItem("kova_user");
    const role = sessionStorage.getItem("kova_role");
    document.querySelectorAll(".create-link").forEach((link) => link.classList.toggle("hidden", !["solicitador", "comprador"].includes(role)));
    button.textContent = username ? "Sair" : "Entrar";
    button.title = username ? `Conectado como ${username}` : "";
    button.href = username ? "#" : `login.html?next=${encodeURIComponent(location.pathname.split("/").pop() + location.search)}`;
  };
  window.addEventListener("authchange", render);
  button.addEventListener("click", async (event) => {
    if (!sessionStorage.getItem("kova_token")) return;
    event.preventDefault();
    try {
      await window.OrderData.request("/api/logout", { method: "POST", auth: true });
      sessionStorage.removeItem("kova_token");
      sessionStorage.removeItem("kova_user");
      sessionStorage.removeItem("kova_role");
      location.reload();
    } catch (error) {
      window.alert(error.message);
    }
  });
  render();
})();
