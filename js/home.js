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
  const panel = document.getElementById("homeTenders");
  const status = document.getElementById("homeTendersStatus");
  const list = document.getElementById("homeTendersList");
  let sequence = 0;
  const expirationLabel = (today, expiresOn) => {
    if (!expiresOn) return "Data de expiração não informada";
    if (expiresOn <= today) return "Expirado";
    const start = new Date(`${today}T00:00:00Z`);
    const end = new Date(`${expiresOn}T00:00:00Z`);
    const days = Math.round((end - start) / 86400000);
    if (!Number.isFinite(days)) return "Data de expiração inválida";
    let months = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth();
    if (end.getUTCDate() < start.getUTCDate()) months--;
    return months > 0 ? `Expirando em ${months} ${months === 1 ? "mês" : "meses"}`
      : `Expirando em ${days} ${days === 1 ? "dia" : "dias"}`;
  };
  const loadTenders = async () => {
    const current = ++sequence;
    const allowed = sessionStorage.getItem("kova_token") && ["solicitador", "comprador", "administrador"].includes(sessionStorage.getItem("kova_role"));
    panel.hidden = !allowed;
    list.replaceChildren();
    if (!allowed) return;
    status.textContent = "Carregando pregões...";
    try {
      const result = await window.OrderData.request("/api/tenders/summary", { auth: true });
      if (current !== sequence) return;
      if (!result || typeof result.today !== "string" || !Array.isArray(result.tenders)) throw new Error("A API retornou uma lista de pregões inválida.");
      status.textContent = result.tenders.length ? "" : "Nenhum pregão cadastrado.";
      result.tenders.forEach((tender) => {
        const row = document.createElement("div");
        row.className = "registration-row";
        const name = document.createElement("strong");
        name.textContent = tender.name;
        const details = document.createElement("span");
        details.textContent = `${expirationLabel(result.today, tender.expiresOn)}${tender.incompleta ? " · Aguardando limites" : ""}`;
        row.append(name, details);
        list.appendChild(row);
      });
    } catch (error) {
      if (current === sequence) status.textContent = error.message;
    }
  };
  window.addEventListener("authchange", loadTenders);
  window.addEventListener("catalogimport", loadTenders);
  window.addEventListener("focus", loadTenders);
  loadTenders();
})();
