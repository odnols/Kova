(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { loadDeliveryOrders, orderIdentifier, money, formatDate, bindDescriptionTooltip } = window.OrderData;
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  const results = $("deliveryResults");
  const hideDescription = bindDescriptionTooltip(results, $("deliveryDescription"));
  let sequence = 0;
  const today = () => {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  };
  const itemName = (name) => {
    const chars = Array.from(name);
    return chars.length > 35 ? `${chars.slice(0, 35).join("")}...` : name;
  };
  const renderOrder = (order) => {
    const identifier = orderIdentifier(order);
    const match = /^(\d{4})-(AF|OS)-(\d+)$/.exec(identifier);
    const label = match ? `${match[2]} ${match[3]}` : identifier;
    const accessibleLabel = match ? `Abrir ${label} de ${match[1]}` : `Abrir ${label}`;
    const date = formatDate(order.data_entrega);
    const validDate = order.data_entrega && date !== "Data inválida";
    const overdue = order.status === "em aberto" && validDate && order.data_entrega < today();
    const deadlineClass = overdue ? " overdue" : validDate && order.data_entrega >= today() ? " on-time" : "";
    return `<article class="supplier-card${overdue ? " overdue" : ""}">
      <div class="supplier-card-head"><div>
        <a class="table-document-link" href="pedido.html?id=${encodeURIComponent(identifier)}" aria-label="${escapeHtml(accessibleLabel)}"><span aria-hidden="true">🔗</span> ${escapeHtml(label)}</a>
        <h3>${escapeHtml(order.descricao)}</h3>
        <p class="muted small">${escapeHtml(order.fornecedor || "Fornecedor não informado")}</p>
      </div><span class="status-pill${order.status === "concluido" ? " concluido" : ""}">${escapeHtml(order.status === "concluido" ? "Finalizado" : order.status === "em aberto" ? "Em aberto" : order.status)}</span></div>
      <div class="supplier-order-meta"><span class="deadline-pill${deadlineClass}">Prazo de entrega: <strong>${escapeHtml(date)}</strong></span></div>
      <div class="delivery-item-list">${order.itens.slice(0, 3).map((item) =>
        `<div class="supplier-item-description"><span class="tender-item-value">${escapeHtml(itemName(item.descricao))}</span><button type="button" class="tender-description-info" data-description="${escapeHtml(item.fullDescription || item.descricao)}" aria-label="Descrição completa de ${escapeHtml(item.descricao)}" aria-describedby="deliveryDescription"><svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></svg></button><span class="muted small">Qtd.: ${escapeHtml(item.quantidade)}</span></div>`
      ).join("")}</div>
      <div class="supplier-card-bottom"><div class="supplier-card-totals"><span>Total <strong>${escapeHtml(money(order.total))}</strong></span>${order.itens.length > 3 ? `<span>${order.itens.length} itens (+${order.itens.length - 3})</span>` : ""}</div></div>
    </article>`;
  };
  const render = (orders) => {
    hideDescription();
    const groups = new Map();
    orders.filter((order) => !order.pedidoPai && !["pendente", "indeferido"].includes(order.status)).forEach((order) => {
      const location = order.deliveryLocation;
      const key = location && order.deliveryLocationId ? order.deliveryLocationId : "";
      if (!groups.has(key)) groups.set(key, { name: location?.name || "Endereço não informado", description: location?.description || "", orders: [] });
      groups.get(key).orders.push(order);
    });
    const sorted = [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR") || a.description.localeCompare(b.description, "pt-BR"));
    results.innerHTML = sorted.map((group) => `<section class="panel delivery-location">
      <h2>${escapeHtml(group.name)}</h2>${group.description ? `<p class="muted delivery-address">${escapeHtml(group.description)}</p>` : ""}
      <div class="supplier-cards">${group.orders.map(renderOrder).join("")}</div></section>`).join("");
    $("deliveryStatus").textContent = sorted.length ? "" : "Nenhum pedido disponível para entrega.";
  };
  const refresh = async () => {
    const current = ++sequence;
    hideDescription();
    results.replaceChildren();
    if (!sessionStorage.getItem("kova_token")) {
      $("deliveryStatus").textContent = "Entre na sua conta para consultar os endereços de entrega.";
      return;
    }
    $("deliveryStatus").textContent = "Carregando entregas...";
    try {
      const orders = await loadDeliveryOrders();
      if (current !== sequence || !sessionStorage.getItem("kova_token")) return;
      render(orders);
    } catch (error) {
      if (current === sequence) $("deliveryStatus").textContent = `Não foi possível carregar as entregas: ${error.message}`;
    }
  };
  window.addEventListener("authchange", refresh);
  refresh();
})();
