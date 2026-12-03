(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { money, loadOrders, setStatus } = window.OrderData;
  let orders = [];
  let currentOrder = null;
  const role = sessionStorage.getItem("kova_role");
  const authenticated = Boolean(sessionStorage.getItem("kova_token"));
  const urlCode = new URLSearchParams(location.search).get("code") || "";
  let loadSequence = 0;

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  const statusName = (status) => status === "concluido" ? "Finalizado" : "Em aberto";
  const localDate = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const toast = (message) => {
    const element = $("toast");
    element.textContent = message;
    element.classList.add("show");
    setTimeout(() => element.classList.remove("show"), 3200);
  };
  const getFilteredOrders = () => {
    const code = $("supplierCodeSearch").value.trim().toLowerCase();
    const query = $("searchInput").value.trim().toLocaleLowerCase("pt-BR");
    const status = $("statusFilter").value;
    let filtered = orders;
    if (code) {
      if (!/^[0-9a-f]{16}$/.test(code)) return { orders: [], code, invalidCode: true };
      filtered = filtered.filter((order) => order.codigo_fornecedor === code);
    }
    if (status) filtered = filtered.filter((order) => order.status === status);
    if (query) {
      filtered = filtered.filter((order) => [order.id, order.descricao, order.AF]
        .some((value) => String(value || "").toLocaleLowerCase("pt-BR").includes(query)));
    }
    return { orders: filtered, code, invalidCode: false };
  };
  const updateStats = (filtered) => {
    $("totalOrders").textContent = filtered.length;
    $("totalValue").textContent = money(filtered.reduce((sum, order) => sum + order.total, 0));
    $("deliveredValue").textContent = money(filtered.reduce((sum, order) => sum + order.valor_entregue, 0));
    $("openValue").textContent = money(filtered.reduce((sum, order) => sum + order.valor_aberto, 0));
  };
  const orderActions = (order) => `
    <div class="order-actions order-actions-wrap">
      ${authenticated ? `<a class="action-btn" href="pedido.html?id=${encodeURIComponent(order.id)}">Detalhes</a>` : ""}
      ${authenticated ? `<button class="action-btn" data-action="json" data-id="${escapeHtml(order.id)}" type="button">JSON</button>` : ""}
      ${role === "comprador" ? `<a class="action-btn" href="criar.html?id=${encodeURIComponent(order.id)}">Editar</a>
      <button class="action-btn status-action" data-action="status" data-status="concluido" data-id="${escapeHtml(order.id)}" type="button" ${order.status === "concluido" ? "disabled" : ""}>Concluído</button>
      <button class="action-btn status-action" data-action="status" data-status="em aberto" data-id="${escapeHtml(order.id)}" type="button" ${order.status === "em aberto" ? "disabled" : ""}>Em aberto</button>` : ""}
    </div>`;
  const renderRegularOrders = (filtered, invalidCode) => {
    if (!filtered.length) {
      const message = invalidCode
        ? "Informe um código do fornecedor."
        : orders.length ? "Nenhum pedido corresponde aos filtros selecionados." : "Nenhum pedido cadastrado.";
      $("ordersList").innerHTML = `<div class="empty-state"><div class="empty-symbol">⌕</div><strong>${message}</strong></div>`;
      return;
    }
    $("ordersList").innerHTML = filtered.map((order) => `
      <article class="order-row">
        <div><div class="order-number">${escapeHtml(order.id)}</div><div class="order-meta">${escapeHtml(order.data)}</div></div>
        <div><div class="order-description">${escapeHtml(order.descricao)}</div><div class="order-meta">Fornecedor: ${escapeHtml(order.fornecedor)} · Código: ${escapeHtml(order.codigo_fornecedor || "—")} · AF: ${escapeHtml(order.AF || "—")}</div><div class="order-meta">Prazo para entrega: ${escapeHtml(order.data_entrega || "Não informado")}</div></div>
        <div><span class="status-pill ${order.status === "concluido" ? "concluido" : ""}">${statusName(order.status)}</span><div class="order-meta">${order.itens.length} item(ns)</div></div>
        <div class="order-financial"><span>Total: ${money(order.total)}</span><span>Entregue: ${money(order.valor_entregue)}</span><strong>Em aberto: ${money(order.valor_aberto)}</strong></div>
        ${orderActions(order)}
      </article>`).join("");
  };
  const renderSupplierOrders = (filtered, code) => {
    if (!filtered.length) {
      $("ordersList").innerHTML = `<div class="empty-state"><strong>${orders.length ? "Nenhum pedido encontrado para este código e status." : "Nenhum pedido cadastrado."}</strong></div>`;
      return;
    }
    const supplier = filtered[0].fornecedor || "Fornecedor não informado";
    const closedCount = filtered.filter((order) => order.status === "concluido").length;
    $("ordersList").innerHTML = `
      <section class="supplier-group">
        <div class="supplier-summary">
          <div class="supplier-summary-heading">
            <div><p class="eyebrow">FORNECEDOR</p><h2>${escapeHtml(supplier)}</h2></div>
            <div class="supplier-code"><span>Código</span><strong>${escapeHtml(code)}</strong></div>
            <span>${filtered.length} pedido(s) · ${closedCount} finalizado(s)</span>
          </div>
        </div>
        <div class="supplier-cards">${filtered.map((order) => {
      const overdue = order.status === "em aberto" && order.data_entrega && order.data_entrega < localDate();
      return `
            <article class="supplier-card${overdue ? " overdue" : ""}">
              <div class="supplier-card-head">
                <div><p class="eyebrow">${escapeHtml(order.id)} · ${escapeHtml(order.data)}</p><h3>${escapeHtml(order.descricao)}</h3></div>
                <div class="supplier-card-badges">${overdue ? '<span class="overdue-pill">Prazo vencido</span>' : ""}<span class="status-pill ${order.status === "concluido" ? "concluido" : ""}">${statusName(order.status)}</span></div>
              </div>
              <div class="supplier-order-meta">
                <span>AF: <strong>${escapeHtml(order.AF || "—")}</strong></span>
                <span>Prazo de entrega: <strong>${escapeHtml(order.data_entrega || "Não informado")}</strong></span>
              </div>
              <div class="table-scroll">
                <table class="items-table supplier-items">
                  <thead><tr><th>Item</th><th>Qtd. total</th><th>Qtd. entregue</th><th>Valor total</th><th>Entregue</th><th>Em aberto</th></tr></thead>
                  <tbody>${order.itens.map((item) => `<tr>
                    <td>${escapeHtml(item.descricao)}</td>
                    <td>${item.quantidade}</td>
                    <td>${item.quantidade_entregue}</td>
                    <td>${money(item.valor_total)}</td>
                    <td>${money(item.valor_entregue)}</td>
                    <td>${money(item.valor_aberto)}</td>
                  </tr>`).join("")}</tbody>
                </table>
              </div>
              <div class="supplier-card-totals"><span>Total <strong>${money(order.total)}</strong></span><span>Entregue <strong>${money(order.valor_entregue)}</strong></span><span>Em aberto <strong>${money(order.valor_aberto)}</strong></span></div>
              ${orderActions(order)}
            </article>`;
    }).join("")}</div>
      </section>`;
  };
  const renderOrders = () => {
    if (!authenticated && !/^[0-9a-f]{16}$/.test(urlCode.trim().toLowerCase())) {
      updateStats([]);
      $("ordersList").innerHTML = urlCode.trim()
        ? '<div class="empty-state"><strong>Código do fornecedor inválido.</strong><p>Verifique o link recebido ou <a href="#login" data-login data-login-next="pedidos.html">entre no sistema</a>.</p></div>'
        : '<div class="empty-state"><strong>Entre no sistema para consultar seus pedidos.</strong><p><a href="#login" data-login>Efetuar login</a> ou utilize o link com o código do fornecedor.</p></div>';
      return;
    }
    const result = getFilteredOrders();
    updateStats(result.orders);
    if (result.code && result.invalidCode) {
      renderRegularOrders([], true);
    } else if (result.code) {
      renderSupplierOrders(result.orders, result.code);
    } else if (role === "fornecedor" && result.orders.length) {
      renderSupplierOrders(result.orders, result.orders[0].codigo_fornecedor);
    } else {
      renderRegularOrders(result.orders, false);
    }
  };
  const load = async () => {
    const sequence = ++loadSequence;
    const code = $("supplierCodeSearch").value.trim().toLowerCase();
    if (!authenticated && !/^[0-9a-f]{16}$/.test(code)) {
      orders = [];
      renderOrders();
      return;
    }
    try {
      const loaded = await loadOrders(authenticated ? "" : code);
      if (sequence !== loadSequence) return;
      orders = loaded;
      const withoutCode = orders.find((order) => order.fornecedor && !order.codigo_fornecedor);
      if (withoutCode) {
        $("codeMigrationNotice").classList.remove("hidden");
        $("legacyEditLink").href = `criar.html?id=${encodeURIComponent(withoutCode.id)}`;
      }
      renderOrders();
    } catch (error) {
      if (sequence !== loadSequence) return;
      orders = [];
      updateStats(orders);
      $("ordersList").innerHTML = `<div class="empty-state"><strong>Não foi possível carregar os pedidos</strong><p>${escapeHtml(error.message)}</p></div>`;
    }
  };
  const downloadOrder = (order) => {
    const blob = new Blob([JSON.stringify(order, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${order.id}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  $("supplierCodeSearch").value = urlCode;
  $("supplierCodeSearch").readOnly = !authenticated;
  if (!authenticated) $("supplierCodeSearch").placeholder = "Código informado no link";
  $("searchInput").addEventListener("input", renderOrders);
  $("supplierCodeSearch").addEventListener("input", renderOrders);
  $("statusFilter").addEventListener("change", renderOrders);
  $("ordersList").addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const order = orders.find((candidate) => candidate.id === button.dataset.id);
    if (!order) return;
    if (button.dataset.action === "json") {
      currentOrder = order;
      $("jsonTitle").textContent = order.id;
      $("jsonContent").textContent = JSON.stringify(order, null, 2);
      $("jsonDialog").showModal();
      return;
    }
    if (button.dataset.action === "status" && button.dataset.status !== order.status) {
      button.disabled = true;
      try {
        const updated = await setStatus(order, button.dataset.status);
        orders = orders.map((candidate) => candidate.id === updated.id ? updated : candidate);
        renderOrders();
        toast(`Status de ${updated.id} alterado para “${statusName(updated.status)}”.`);
      } catch (error) {
        button.disabled = false;
        window.alert(error.message);
      }
    }
  });
  $("closeJson").addEventListener("click", () => $("jsonDialog").close());
  $("downloadJsonBtn").addEventListener("click", () => {
    if (currentOrder) downloadOrder(currentOrder);
  });
  load();
})();
