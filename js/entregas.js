(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { loadDeliveryOrders, orderIdentifier, money, shortItemDescription, formatDate, bindDescriptionTooltip } = window.OrderData;
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  const results = $("deliveryResults");
  const hideDescription = bindDescriptionTooltip(results, $("deliveryDescription"));
  let sequence = 0;
  const isAF = (order) => order.tipo_documento === "AF" || /^(\d{4})-AF-\d+$/.test(orderIdentifier(order));
  const isIssuedDocument = (order) => Boolean(order.identificado && order.tipo_documento && order.AF && order.codigo_documento) ||
    /^(\d{4})-(AF|OS)-\d+$/.test(orderIdentifier(order));
  const formatItemIndex = (value) => escapeHtml(value === "" ? "—" : value ?? "—");
  const totalOrders = (orders) => money(orders.reduce((sum, order) => sum + order.valor_aberto, 0));
  const orderLink = (order) => {
    const identifier = orderIdentifier(order);
    const match = /^(\d{4})-(AF|OS)-(\d+)$/.exec(identifier);
    const label = match ? `${match[2]} ${match[3]}` : identifier;
    const accessibleLabel = match ? `Abrir ${label} de ${match[1]}` : `Abrir ${label}`;
    return `<a class="table-document-link" href="pedido.html?id=${encodeURIComponent(identifier)}" aria-label="${escapeHtml(accessibleLabel)}"><span aria-hidden="true">🔗</span> ${escapeHtml(label)}</a>`;
  };
  const today = () => {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  };
  const renderOrder = (order) => {
    const date = formatDate(order.data_entrega);
    const validDate = order.data_entrega && date !== "Data inválida";
    const overdue = order.status === "em aberto" && validDate && order.data_entrega < today();
    const deadlineClass = overdue ? " overdue" : validDate && order.data_entrega >= today() ? " on-time" : "";
    return `<article class="supplier-card${overdue ? " overdue" : ""}">
      <div class="supplier-card-head"><div>
        ${orderLink(order)}
        <h3>${escapeHtml(order.descricao)}</h3>
        <p class="muted small">${escapeHtml(order.fornecedor || "Fornecedor não informado")}</p>
      </div><span class="status-pill${order.status === "concluido" ? " concluido" : ""}">${escapeHtml(order.status === "concluido" ? "Finalizado" : order.status === "em aberto" ? "Em aberto" : order.status)}</span></div>
      <div class="supplier-order-meta"><span class="deadline-pill${deadlineClass}">Prazo de entrega: <strong>${escapeHtml(date)}</strong></span></div>
      <table class="delivery-items-table"><thead><tr><th scope="col" class="col-lot">Lote</th><th scope="col" class="col-item">Item</th><th scope="col" class="col-name">Descrição</th><th scope="col" class="col-quantity">Quantidade</th></tr></thead><tbody>${order.itens.map((item) =>
        `<tr><td class="delivery-item-index">${formatItemIndex(item.lot ?? item.lote)}</td><td class="delivery-item-index">${formatItemIndex(item.number ?? item.numero)}</td><td class="delivery-item-name"><span>${escapeHtml(shortItemDescription(item.descricao))}</span><button type="button" class="tender-description-info" data-description="${escapeHtml(item.fullDescription || item.descricao)}" data-unit="${escapeHtml(item.unidade || "")}" aria-label="Descrição completa de ${escapeHtml(item.descricao)}" aria-describedby="deliveryDescription"><svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></svg></button></td><td class="delivery-item-quantity">Qtd.: ${escapeHtml(item.quantidade)}</td></tr>`
      ).join("")}</tbody></table>
      <div class="supplier-card-bottom"><div class="supplier-card-totals"><span>${isAF(order) ? "Em aberto" : "Total"} <strong>${escapeHtml(money(isAF(order) ? order.valor_aberto : order.total))}</strong></span>${order.itens.length > 3 ? `<span>${order.itens.length} itens</span>` : ""}</div></div>
    </article>`;
  };
  const render = (orders) => {
    hideDescription();
    const groups = new Map();
    orders.filter((order) => !order.pedidoPai && order.status === "em aberto" && isIssuedDocument(order)).forEach((order) => {
      const location = order.deliveryLocation;
      const key = location && order.deliveryLocationId ? order.deliveryLocationId : "";
      if (!groups.has(key)) groups.set(key, { name: location?.name || "Endereço não informado", description: location?.description || "", orders: [] });
      groups.get(key).orders.push(order);
    });
    const sorted = [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR") || a.description.localeCompare(b.description, "pt-BR"));
    results.innerHTML = sorted.map((group, index) => {
      const afs = group.orders.filter(isAF);
      const pending = afs.filter((order) => order.status === "em aberto");
      return `<section class="panel delivery-location">
        <div class="delivery-location-heading"><div><h2>${escapeHtml(group.name)}</h2>${group.description ? `<p class="muted delivery-address">${escapeHtml(group.description)}</p>` : ""}</div>
        <button type="button" class="btn btn-secondary delivery-summary-toggle" aria-expanded="false" aria-controls="delivery-summary-${index}">Ver AFs em aberto</button></div>
        <div class="delivery-normal"><div class="supplier-cards">${group.orders.map(renderOrder).join("")}</div>
        <p class="delivery-location-total">Valor em aberto das AFs do endereço: <strong>${escapeHtml(totalOrders(afs))}</strong></p></div>
        <div id="delivery-summary-${index}" class="delivery-summary" hidden>
          ${pending.length ? pending.map((order) => `<article class="delivery-summary-order"><div class="summary-left">${orderLink(order)}<span>${escapeHtml(order.descricao)}</span><span>${escapeHtml(order.fornecedor || "Fornecedor não informado")}</span></div><div class="summary-right"><span class="summary-pill summary-deadline">Prazo: ${escapeHtml(formatDate(order.data_entrega))}</span><span class="summary-pill summary-amount">Em aberto: <strong>${escapeHtml(money(order.valor_aberto))}</strong></span></div></article>`).join("") : `<p class="muted">Nenhuma AF em aberto neste endereço.</p>`}
          <p class="delivery-location-total">Valor em aberto das AFs listadas: <strong>${escapeHtml(totalOrders(pending))}</strong></p>
        </div></section>`;
    }).join("");
    $("deliveryStatus").textContent = sorted.length ? "" : "Nenhum pedido disponível para entrega.";
  };
  results.addEventListener("click", (event) => {
    const button = event.target.closest(".delivery-summary-toggle");
    if (!button || !results.contains(button)) return;
    const section = button.closest(".delivery-location");
    const summary = section.querySelector(".delivery-summary");
    const showingSummary = summary.hidden;
    hideDescription();
    summary.hidden = !showingSummary;
    section.querySelector(".delivery-normal").hidden = showingSummary;
    button.setAttribute("aria-expanded", String(showingSummary));
    button.textContent = showingSummary ? "Voltar aos cartões" : "Ver AFs em aberto";
  });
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
