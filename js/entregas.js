(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { loadDeliveryOrders, orderIdentifier, money, shortItemDescription, formatDate, bindDescriptionTooltip, pickupLocationDescription, formatDeliveryAddress, pickupLocationLabel } = window.OrderData;
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  const results = $("deliveryResults");
  const hideDescription = bindDescriptionTooltip(results, $("deliveryDescription"));
  let sequence = 0;
  let activeMode = "delivery";
  let loadedOrders = [];
  const isAF = (order) => order.tipo_documento === "AF" || /^(\d{4})-AF-\d+$/.test(orderIdentifier(order));
  const isIssuedDocument = (order) => Boolean(order.identificado && order.tipo_documento && order.AF && order.codigo_documento) ||
    /^(\d{4})-(AF|OS)-\d+$/.test(orderIdentifier(order));
  const formatItemIndex = (value) => escapeHtml(value === "" ? "—" : value ?? "—");
  const totalOrders = (orders) => money(orders.reduce((sum, order) => sum + order.valor_aberto, 0));
  const deliveryLocationDescription = (location) => {
    if (!location) return "";
    // Endereços de entrega podem chegar como descrição textual ou como campos
    // estruturados (CEP, número, logradouro e complemento), assim como a coleta.
    const rawDescription = location.description ||
      (location.cep ? pickupLocationDescription(location) : location.address || "");
    return formatDeliveryAddress?.(rawDescription) || rawDescription;
  };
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
  const deadlineClass = (order, date) => {
    const validDate = order.data_entrega && date !== "Data inválida";
    return order.status === "em aberto" && validDate && order.data_entrega < today() ? " overdue"
      : validDate && order.data_entrega >= today() ? " on-time" : "";
  };
  const pickupLabel = (order, date) => {
    return order.pickupRequired && order.status === "em aberto"
      ? '<span class="deadline-pill pickup-required-pill">Necessita coleta, verificar detalhes no 🔗</span>'
      : `<span class="deadline-pill${deadlineClass(order, date)}">Prazo de entrega: <strong>${escapeHtml(date)}</strong></span>`;
  };
  const renderOrder = (order) => {
    const date = formatDate(order.data_entrega);
    const deadline = deadlineClass(order, date);
    const overdue = deadline === " overdue";
    const af = isAF(order);
    const visibleItems = af ? order.itens.slice(0, 3) : order.itens;
    const remainingItems = order.itens.length - visibleItems.length;
    return `<article class="supplier-card${overdue ? " overdue" : ""}">
      <div class="supplier-card-head"><div>
        ${orderLink(order)}
        <h3>${escapeHtml(order.descricao)}</h3>
        <p class="muted small">${escapeHtml(order.fornecedor || "Fornecedor não informado")}</p>
      </div><span class="status-pill${order.status === "concluido" ? " concluido" : ""}">${escapeHtml(order.status === "concluido" ? "Finalizado" : order.status === "em aberto" ? "Em aberto" : order.status)}</span></div>
      <div class="supplier-order-meta">${pickupLabel(order, date)}</div>
      <div class="table-scroll"><table class="items-table consolidated-table"><thead><tr><th scope="col">Lote</th><th scope="col">Item</th><th scope="col">Descrição</th><th scope="col">Quantidade</th></tr></thead><tbody>${visibleItems.map((item) =>
        `<tr><td><span class="tender-item-value">${escapeHtml(formatItemIndex(item.lot ?? item.lote))}</span></td><td><span class="tender-item-value">${escapeHtml(formatItemIndex(item.number ?? item.numero))}</span></td><td><div class="requested-item-summary"><span class="tender-item-value table-item-description"><span>${escapeHtml(shortItemDescription(item.descricao))}</span></span><button type="button" class="item-info" data-description="${escapeHtml(item.fullDescription || item.descricao)}" data-unit="${escapeHtml(item.unidade || "")}" aria-label="Descrição completa de ${escapeHtml(item.descricao)}" aria-describedby="deliveryDescription">i</button></div></td><td><span class="tender-item-value">${escapeHtml(item.quantidade)}</span></td></tr>`
      ).join("")}</tbody></table></div>
      <div class="supplier-card-bottom"><div class="supplier-card-totals"><span>${af ? "Em aberto" : "Total"} <strong>${escapeHtml(money(af ? order.valor_aberto : order.total))}</strong></span>${order.itens.length > 3 ? `<span>${order.itens.length} itens${remainingItems ? ` (+${remainingItems})` : ""}</span>` : ""}</div></div>
    </article>`;
  };
  const renderSummaryOrder = (order) => {
    const date = formatDate(order.data_entrega);
    return `<article class="delivery-summary-order"><div class="summary-left">${orderLink(order)}<span>${escapeHtml(order.descricao)}</span><span>${escapeHtml(order.fornecedor || "Fornecedor não informado")}</span></div><div class="summary-right">${pickupLabel(order, date)}<span class="deadline-pill">Em aberto: <strong>${escapeHtml(money(order.valor_aberto))}</strong></span></div></article>`;
  };
  const render = (orders) => {
    hideDescription();
    const groups = new Map();
    const pickupMode = activeMode === "pickup";
    orders.filter((order) => !order.pedidoPai && order.status === "em aberto" && isIssuedDocument(order) &&
      Boolean(order.pickupRequired) === pickupMode).forEach((order) => {
      const location = pickupMode ? order.pickupLocation : order.deliveryLocation;
      const key = pickupMode
        ? JSON.stringify([location?.name, location?.cep, location?.number, location?.address, location?.complement])
        : location && order.deliveryLocationId ? order.deliveryLocationId : "";
      const description = pickupMode ? pickupLocationLabel(location) : deliveryLocationDescription(location);
      if (!groups.has(key)) groups.set(key, {
        name: location?.name || (pickupMode ? "Local de coleta não informado" : "Endereço não informado"),
        description, orders: []
      });
      groups.get(key).orders.push(order);
    });
    const sorted = [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR") || a.description.localeCompare(b.description, "pt-BR"));
    results.innerHTML = sorted.map((group, index) => {
      const afs = group.orders.filter(isAF);
      const pending = afs.filter((order) => order.status === "em aberto");
      const placeLabel = pickupMode ? "local de coleta" : "endereço";
      return `<section class="panel delivery-location">
        <div class="delivery-location-heading"><div><h2>${escapeHtml(group.name)}</h2>${group.description ? `<p class="muted delivery-address">${escapeHtml(group.description)}</p>` : ""}</div>
        <button type="button" class="btn btn-secondary delivery-summary-toggle" aria-expanded="false" aria-controls="delivery-summary-${index}">Ver em lista</button></div>
        <div class="delivery-normal"><div class="supplier-cards">${group.orders.map(renderOrder).join("")}</div>
        <p class="delivery-location-total">Valor em aberto dos pedidos no ${placeLabel}: <strong>${escapeHtml(totalOrders(group.orders))}</strong></p></div>
        <div id="delivery-summary-${index}" class="delivery-summary" hidden>
          ${pending.length ? pending.map(renderSummaryOrder).join("") : `<p class="muted">Nenhuma AF em aberto neste endereço.</p>`}
          <p class="delivery-location-total">Valor em aberto dos pedidos: <strong>${escapeHtml(totalOrders(pending))}</strong></p>
        </div></section>`;
    }).join("");
    $("deliveryStatus").textContent = sorted.length ? "" :
      `Nenhum pedido disponível para ${pickupMode ? "coleta" : "entrega"}.`;
  };
  $("deliveryModeFilters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-delivery-mode]");
    if (!button || !["delivery", "pickup"].includes(button.dataset.deliveryMode)) return;
    activeMode = button.dataset.deliveryMode;
    $("deliveryModeFilters").querySelectorAll("[data-delivery-mode]").forEach((filter) => {
      const selected = filter === button;
      filter.classList.toggle("active", selected);
      filter.setAttribute("aria-pressed", String(selected));
    });
    render(loadedOrders);
  });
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
    button.textContent = showingSummary ? "Voltar aos cartões" : "Ver em lista";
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
      loadedOrders = orders;
      render(orders);
    } catch (error) {
      if (current === sequence) $("deliveryStatus").textContent = `Não foi possível carregar as entregas: ${error.message}`;
    }
  };
  window.addEventListener("authchange", refresh);
  refresh();
})();
