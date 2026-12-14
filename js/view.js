(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { money, shortItemDescription, formatDate, loadOrders, setStatus, orderLabel, orderIdentifier, formatTaxDocument, supplierKey, normalizeTaxDocument, supplierCodeFromDocument, bindDescriptionTooltip } = window.OrderData;
  let orders = [];
  let sharedOrders = [];
  let currentOrder = null;
  let pendingStatus = null;
  let departments = [];
  const role = sessionStorage.getItem("kova_role");
  const authenticated = Boolean(sessionStorage.getItem("kova_token"));
  const urlCode = new URLSearchParams(location.search).get("code") || "";
  const urlTenderId = new URLSearchParams(location.search).get("tender") || "";
  let loadSequence = 0;
  let currentStatusFilter = "";
  let loadedShareCode = "";
  let documentSupplierCode = "";
  let lookupSequence = 0;
  const isShortShareCode = (code) => /^[A-Za-z0-9]{10}$/.test(code);
  const isLegacyCode = (code) => /^(?:[0-9a-f]{16}|[0-9a-f]{32}|[0-9a-f]{64})$/i.test(code);

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  const formatItemIndex = (value) => escapeHtml(value === "" ? "—" : value ?? "—");
  const statusName = (status) => ({ concluido: "Finalizado", cancelado: "Cancelado", pendente: "Pendente", aprovado: "Aprovado",
    indeferido: "Indeferido", formalizado: "Formalizado", "em aberto": "Em aberto" })[status] || status;
  const completionLabel = (order) => {
    const completionComment = [...(order.comentarios || [])].reverse()
      .find((comment) => typeof comment.texto === "string" && comment.texto.startsWith("Pedido concluído por "));
    const completedAt = order.completedAt || completionComment?.data;
    return `Finalizado em: ${completedAt ? formatDate(String(completedAt).slice(0, 10)) : "Não informado"}`;
  };
  const cancellationLabel = (order) =>
    `Cancelado em: ${order.cancelledAt ? formatDate(order.cancelledAt) : "Não informado"}`;
  const isAFOS = (order) => ["AF", "OS"].includes(order.tipo_documento) && Boolean(order.AF);
  const localDate = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const isOverdue = (order) => order.status === "em aberto" && order.data_entrega && order.data_entrega < localDate();
  const displayOrderLabel = (order) => order.identificado && order.tipo_documento && order.AF && /^\d{4}/.test(order.data)
    ? `${order.data.slice(2, 4)} ${order.tipo_documento} ${order.AF.replace(/^0+(?=\d)/, "")}`
    : orderLabel(order);
  const renderOrderLabel = (order) => {
    const identifier = orderIdentifier(order);
    if (order.pickupRequired) {
      const message = "Necessita coleta, verificar detalhes";
      return `<a class="table-document-link" href="pedido.html?id=${encodeURIComponent(identifier)}" aria-label="${escapeHtml(`${message}: ${displayOrderLabel(order)}`)}">${message}</a>`;
    }
    const document = /^(\d{4})-(AF|OS)-(\d+)$/.exec(identifier);
    if (!document) return escapeHtml(displayOrderLabel(order));
    const label = `${document[2]} ${document[3]}`;
    return `<a class="table-document-link" href="pedido.html?id=${encodeURIComponent(identifier)}" aria-label="Abrir ${escapeHtml(label)} de ${document[1]}"><span aria-hidden="true">🔗</span> ${escapeHtml(label)}</a>`;
  };
  const deadlineClass = (order) => isOverdue(order) ? " overdue" :
    order.data_entrega >= localDate() ? " on-time" : "";
  const toast = (message) => {
    if (typeof window.showSystemToast === "function") {
      window.showSystemToast(message, "success");
      return;
    }
    const element = $("toast");
    element.textContent = message;
    element.classList.add("show");
    setTimeout(() => element.classList.remove("show"), 3200);
  };
  
  const initializeFilterUI = () => {
    const isRequesterOrBuyer = authenticated && ["solicitador", "comprador", "administrador"].includes(role);
    const canFilterStatus = isRequesterOrBuyer || (authenticated && role === "fornecedor");
    $("publicNotice").hidden = authenticated;
    const pillButtonsContainer = $("supplierPillButtons");
    pillButtonsContainer.hidden = !canFilterStatus;
    pillButtonsContainer.querySelectorAll(".pill-btn.auth-only").forEach((btn) => {
      btn.classList.toggle("show", isRequesterOrBuyer);
    });
    if (canFilterStatus) {
      pillButtonsContainer.querySelectorAll(".pill-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          currentStatusFilter = btn.dataset.status;
          updatePillButtons();
          renderOrders();
        });
      });
      updatePillButtons();
    }
  };
  
  const updatePillButtons = () => {
    $("supplierPillButtons").querySelectorAll(".pill-btn").forEach((btn) => {
      const active = btn.dataset.status === currentStatusFilter;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  };
  
  const getFilteredOrders = () => {
    const rawQuery = $("searchInput").value.trim();
    const query = supplierKey(rawQuery);
    const normalizedDocument = normalizeTaxDocument(rawQuery);
    const shareQuery = isLegacyCode(rawQuery) ? rawQuery.toLowerCase() : rawQuery;
    const status = currentStatusFilter;
    const existingIds = new Set(orders.map((order) => order.id));
    const combined = [...orders, ...sharedOrders.filter((order) => !existingIds.has(order.id))];
    const sharedIds = new Set(sharedOrders.map((order) => order.id));
    let filtered = combined.filter((order) => {
      if (order.origem !== "dispensa") return true;
      return order.status === "pendente" ||
        (order.status === "aprovado" && ["comprador", "administrador"].includes(role));
    });
    if (urlTenderId) filtered = filtered.filter((order) => order.tenderId === urlTenderId);
    if (status) filtered = status === "atrasado"
      ? filtered.filter(isOverdue)
      : filtered.filter((order) => order.status === status);
    if (query) {
      filtered = filtered.filter((order) =>
        (shareQuery === loadedShareCode && sharedIds.has(order.id)) ||
        (documentSupplierCode && order.codigo_fornecedor === documentSupplierCode) ||
        window.OrderData.matchesOrderIdentifier(order, rawQuery.toUpperCase()) ||
        [order.id, orderIdentifier(order), orderLabel(order), order.descricao, order.titulo, order.AF,
          order.fornecedor, order.codigo_fornecedor, order.codigo_publico, order.cnpj_fornecedor]
          .some((value) => supplierKey(value).includes(query)) ||
        (/\d/.test(normalizedDocument) && normalizeTaxDocument(order.cnpj_fornecedor).includes(normalizedDocument)));
    }
    const code = shareQuery === loadedShareCode && sharedOrders.length ? shareQuery
      : isLegacyCode(rawQuery) && filtered.some((order) =>
        order.codigo_fornecedor === rawQuery.toLowerCase() || order.codigo_publico === rawQuery.toLowerCase()) ? rawQuery : "";
    const visible = filtered.filter((order) => !order.pedidoPai);
    const sameSupplier = new Set(visible.map((order) => order.codigo_fornecedor || order.fornecedor)).size <= 1;
    return { orders: visible, code: sameSupplier ? code : "", sameSupplier };
  };
  const updateStats = (all) => {
    const filtered = all.filter((order) => !order.pedidoPai);
    $("totalOrders").textContent = all.length;
    $("totalValue").textContent = money(filtered.reduce((sum, order) => sum + (order.origem === "dispensa"
      ? (order.status === "indeferido" ? 0 : order.itens.filter((item) => !item.formalizacaoId).reduce((total, item) => total + item.valor_total, 0))
      : order.total), 0));
    $("deliveredValue").textContent = money(filtered.reduce((sum, order) => sum + order.valor_entregue, 0));
    $("openValue").textContent = money(filtered.reduce((sum, order) => sum + (order.origem === "dispensa"
      ? (order.status === "indeferido" ? 0 : order.itens.filter((item) => !item.formalizacaoId).reduce((total, item) => total + item.valor_aberto, 0))
      : order.valor_aberto), 0));
  };
  const orderActions = (order) => `
    <div class="order-actions order-actions-wrap">
      ${authenticated ? `<a class="action-btn" href="pedido.html?id=${encodeURIComponent(orderIdentifier(order))}">Detalhes</a>` : ""}
      ${authenticated ? `<button class="action-btn" data-action="json" data-id="${escapeHtml(order.id)}" type="button">JSON</button>` : ""}
      ${["comprador", "administrador"].includes(role) && order.origem !== "dispensa" && !order.pedidoPai
        ? `<a class="action-btn" href="criar.html?id=${encodeURIComponent(order.id)}">Editar</a>${order.status === "pendente"
          ? `<button class="action-btn status-action" data-action="status" data-status="em aberto" data-id="${escapeHtml(order.id)}" type="button">Liberar pedido</button>` : ""}`
        : ""}
    </div>`;
  const renderRegularOrders = (filtered) => {
    if (!filtered.length) {
      const message = orders.length || sharedOrders.length
        ? "Nenhum pedido corresponde aos filtros selecionados." : "Nenhum pedido cadastrado.";
      $("ordersList").innerHTML = `<div class="empty-state"><div class="empty-symbol">⌕</div><strong>${message}</strong></div>`;
      return;
    }
    const getDepartmentColor = (departmentId) => {
      const dept = departments.find((d) => d.id === departmentId);
      return dept?.color || "";
    };
    $("ordersList").innerHTML = filtered.map((order) => {
      const deptColor = getDepartmentColor(order.departmentId);
      const overdue = isOverdue(order);
      const completed = order.status === "concluido";
      const cancelled = order.status === "cancelado";
      const completedDocument = completed && isAFOS(order);
      const cancelledDocument = cancelled && isAFOS(order);
      const statusClass = completed ? "concluido" : cancelled ? "cancelado" : "";
      const colorStyle = deptColor ? `style="border-left: ${overdue ? 8 : 4}px solid ${escapeHtml(deptColor)}"` : "";
      return `
      <article class="order-row${overdue ? " overdue" : ""}${completed ? " completed" : ""}${cancelled ? " cancelado" : ""}" ${colorStyle}>
        <div><div class="order-number">${renderOrderLabel(order)}</div><div class="order-meta">Emissão: ${escapeHtml(formatDate(order.data))}</div></div>
        <div>
          <div class="order-description">${escapeHtml(order.titulo || order.descricao)}</div>
          <div class="order-meta">${order.origem === "dispensa" ? "Dispensa de licitação · valor estimado" : `Fornecedor: ${escapeHtml(order.fornecedor)}`}${!order.identificado && order.AF ? ` · ${escapeHtml(order.tipo_documento || "AF/OS")}: ${escapeHtml(order.AF)}` : ""}</div>
          <div class="order-meta">${cancelledDocument
            ? `<span class="status-pill cancelado cancellation-date-pill">${escapeHtml(cancellationLabel(order))}</span>`
            : completedDocument
            ? `<span class="status-pill concluido completion-date-pill">${escapeHtml(completionLabel(order))}</span>`
            : `<span class="deadline-pill${deadlineClass(order)}">Prazo de entrega: ${escapeHtml(formatDate(order.data_entrega))}</span>`}</div>
          ${order.desdobros?.length ? `<div class="order-meta">Desdobro${order.desdobros.length > 1 ? "s" : ""}: ${escapeHtml(order.desdobros.join(", "))}</div>` : ""}
        </div>
        <div><span class="status-pill ${statusClass}">${statusName(order.status)}</span><div class="order-meta">${order.itens.length} item(ns)</div></div>
        <div class="order-financial">${order.tipo_documento === "AF" ? "" : `<span>Total: ${money(order.total)}</span><span>Entregue: ${money(order.valor_entregue)}</span>`}${completedDocument ? "" : `<strong>Em aberto: ${money(order.valor_aberto)}</strong>`}</div>
        ${orderActions(order)}
      </article>`;
    }).join("");
  };
  const renderSupplierOrders = (filtered) => {
    if (!filtered.length) {
      $("ordersList").innerHTML = `<div class="empty-state"><strong>${orders.length ? "Nenhum pedido encontrado para este código e status." : "Nenhum pedido cadastrado."}</strong></div>`;
      return;
    }
    const supplier = filtered[0].fornecedor || "Fornecedor não informado";
    const closedCount = filtered.filter((order) => order.status === "concluido").length;
    const supplierTaxId = filtered[0].cnpj_fornecedor ? formatTaxDocument(filtered[0].cnpj_fornecedor) : "";
    $("ordersList").innerHTML = `
      <section class="supplier-group">
        <div class="supplier-summary">
          <div class="supplier-summary-heading">
            <div>
              <p class="eyebrow">FORNECEDOR</p>
              <h2>${escapeHtml(supplier)}</h2>
              ${supplierTaxId ? `<p class="muted small">${escapeHtml(supplierTaxId)}</p>` : ""}
            </div>
            <span>${filtered.length} pedido(s) · ${closedCount} finalizado(s)</span>
          </div>
        </div>
        <div class="supplier-cards">${filtered.map((order) => {
      const overdue = isOverdue(order);
      const completed = order.status === "concluido";
      const cancelled = order.status === "cancelado";
      const completedDocument = completed && isAFOS(order);
      const cancelledDocument = cancelled && isAFOS(order);
      const statusClass = completed ? "concluido" : cancelled ? "cancelado" : "";
      const isAF = order.tipo_documento === "AF";
      const displayItems = order.itens.slice(0, 3);
      const hasMoreItems = order.itens.length > 3;
      return `
            <article class="supplier-card${overdue ? " overdue" : ""}${completed ? " completed" : ""}${cancelled ? " cancelado" : ""}">
              <div class="supplier-card-head">
                <div><p class="eyebrow">${renderOrderLabel(order)} · Emissão: ${escapeHtml(formatDate(order.data))}</p><h3>${escapeHtml(order.titulo || order.descricao)}</h3></div>
                <div class="supplier-card-badges"><span class="status-pill ${statusClass}">${statusName(order.status)}</span></div>
              </div>
              <div class="supplier-order-meta">
                ${!order.identificado && order.AF ? `<span>${escapeHtml(order.tipo_documento || "AF/OS")}: <strong>${escapeHtml(order.AF)}</strong></span>` : ""}
                ${cancelledDocument
                  ? `<span class="status-pill cancelado cancellation-date-pill">${escapeHtml(cancellationLabel(order))}</span>`
                  : completedDocument
                  ? `<span class="status-pill concluido completion-date-pill">${escapeHtml(completionLabel(order))}</span>`
                  : `<span class="deadline-pill${deadlineClass(order)}">Prazo de entrega: <strong>${escapeHtml(formatDate(order.data_entrega))}</strong></span>`}
                ${order.desdobros?.length ? `<span>Desdobro${order.desdobros.length > 1 ? "s" : ""}: <strong>${escapeHtml(order.desdobros.join(", "))}</strong></span>` : ""}
              </div>
              <div class="table-scroll">
                <table class="items-table supplier-items">
                  <thead><tr><th>Lote</th><th>Item</th><th>Descrição do item</th><th>Qtd. total</th><th>Qtd. entregue</th>${isAF ? "" : "<th>Valor total</th><th>Entregue</th>"}${completedDocument ? "" : "<th>Em aberto</th>"}</tr></thead>
                  <tbody>${displayItems.map((item) => `<tr>
                    <td><span class="tender-item-value">${formatItemIndex(item.lot ?? item.lote)}</span></td>
                    <td><span class="tender-item-value">${formatItemIndex(item.number ?? item.numero)}</span></td>
                    <td><div class="supplier-item-description"><span class="tender-item-value">${escapeHtml(shortItemDescription(item.descricao))}</span><button type="button" class="tender-description-info" data-description="${escapeHtml(item.fullDescription || item.descricao)}" data-unit="${escapeHtml(item.unidade || "")}" aria-label="Descrição completa de ${escapeHtml(item.descricao)}" aria-describedby="itemDescription"><svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></svg></button></div></td>
                    <td><span class="tender-item-value">${item.quantidade}${item.quantidade_cancelada ? ` (cancelado: ${item.quantidade_cancelada})` : ""}</span></td>
                    <td><span class="tender-item-value">${item.quantidade_entregue}</span></td>
                    ${isAF ? "" : `<td><span class="tender-item-value">${money(item.valor_total)}</span></td>
                    <td><span class="tender-item-value">${money(item.valor_entregue)}</span></td>`}
                    ${completedDocument ? "" : `<td><span class="tender-item-value">${money(item.valor_aberto)}</span></td>`}
                  </tr>`).join("")}</tbody>
                </table>
              </div>
              <div class="supplier-card-bottom">
                <div class="supplier-card-totals">${isAF ? "" : `<span>Total <strong>${money(order.total)}</strong></span><span>Entregue <strong>${money(order.valor_entregue)}</strong></span>`}${completedDocument ? "" : `<span>Em aberto <strong>${money(order.valor_aberto)}</strong></span>`}</div>
                ${hasMoreItems ? `<div class="items-count">+${order.itens.length - 3} item(ns)</div>` : ""}
              </div>
              ${orderActions(order)}
            </article>`;
    }).join("")}</div>
      </section>`;
  };
  const renderOrders = () => {
    hideItemDescription();
    const urlCodeValue = urlCode.trim();
    const isHexCode = isLegacyCode(urlCodeValue);
    const isTaxDoc = /^(?:\d{11}|[0-9a-z]{14})$/i.test(urlCodeValue);
    
    if (!authenticated && urlCodeValue && !isHexCode && !isShortShareCode(urlCodeValue) && !isTaxDoc) {
      updateStats([]);
      $("ordersList").innerHTML = '<div class="empty-state"><strong>Código inválido.</strong><p>Verifique o link recebido ou <a href="#login" data-login data-login-next="pedidos.html">entre no sistema</a>.</p></div>';
      return;
    }
    if (!authenticated && !urlCodeValue) {
      updateStats([]);
      $("ordersList").innerHTML = '<div class="empty-state"><strong>Abra um link de compartilhamento ou entre na sua conta para pesquisar pedidos.</strong></div>';
      return;
    }
    const result = getFilteredOrders();
    updateStats(result.orders);
    if ((!authenticated && urlCodeValue) || result.code) {
      renderSupplierOrders(result.orders);
    } else if (role === "fornecedor" && result.orders.length && result.sameSupplier) {
      renderSupplierOrders(result.orders);
    } else {
      renderRegularOrders(result.orders);
    }
  };
  const load = async () => {
    const sequence = ++loadSequence;
    const rawCode = urlCode.trim();
    const isShortCode = isShortShareCode(rawCode);
    const code = isShortCode ? rawCode : rawCode.toLowerCase();
    const isHexCode = isLegacyCode(code);
    const isTaxDoc = /^(?:\d{11}|[0-9a-z]{14})$/.test(code);
    
    if (!authenticated && code && !isHexCode && !isShortCode && !isTaxDoc) {
      orders = [];
      renderOrders();
      return;
    }
    if (!authenticated && !code) {
      renderOrders();
      return;
    }
    try {
      const [loaded, depts] = await Promise.all([
        loadOrders(authenticated ? "" : code),
        authenticated ? window.DepartmentData.load() : Promise.resolve([])
      ]);
      if (sequence !== loadSequence) return;
      orders = loaded;
      departments = depts;
      const withoutCode = orders.find((order) => order.fornecedor && !order.codigo_fornecedor);
      if (withoutCode) {
        $("codeMigrationNotice").classList.remove("hidden");
      }
      renderOrders();
      if (authenticated) updateSearchLookup();
    } catch (error) {
      if (sequence !== loadSequence) return;
      orders = [];
      updateStats(orders);
      $("ordersList").innerHTML = `<div class="empty-state"><strong>Não foi possível carregar os pedidos</strong><p>${escapeHtml(error.message)}</p></div>`;
    }
  };
  const updateSearchLookup = async () => {
    const sequence = ++lookupSequence;
    const query = $("searchInput").value.trim();
    const normalized = normalizeTaxDocument(query);
    const shareCode = authenticated && (isShortShareCode(query) || /^[a-f0-9]{64}$/i.test(query))
      ? (isShortShareCode(query) ? query : query.toLowerCase()) : "";
    const taxDocument = /\d/.test(normalized) && /^(?:\d{11}|[A-Z0-9]{14})$/.test(normalized) ? normalized : "";
    sharedOrders = [];
    loadedShareCode = "";
    documentSupplierCode = "";
    $("searchStatus").textContent = "";
    renderOrders();
    if (!shareCode && !taxDocument) return;
    try {
      const supplierCode = taxDocument ? await supplierCodeFromDocument(taxDocument) : "";
      if (sequence !== lookupSequence) return;
      const shared = shareCode ? await loadOrders(shareCode) : [];
      if (sequence !== lookupSequence) return;
      documentSupplierCode = supplierCode;
      sharedOrders = shared;
      loadedShareCode = shareCode;
      renderOrders();
    } catch (error) {
      if (sequence === lookupSequence) $("searchStatus").textContent = `Não foi possível concluir a pesquisa: ${error.message}`;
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
  const changeStatus = async (order, status, document = {}) => {
    const updated = await setStatus(order, status, document);
    orders = orders.map((candidate) => candidate.id === updated.id
      ? { ...updated, deliveryLocation: candidate.deliveryLocation } : candidate);
    renderOrders();
    toast(`Status de ${orderLabel(updated)} alterado para “${statusName(updated.status)}”.`);
  };

  $("searchInput").value = authenticated ? urlCode : "";
  if (!authenticated) $("searchInput").placeholder = "Pesquisar pedidos do fornecedor consultado";
  if (urlTenderId) $("ordersHeading").textContent = "Pedidos deste pregão";
  $("searchInput").addEventListener("input", updateSearchLookup);
  initializeFilterUI();
  const hideItemDescription = bindDescriptionTooltip($("ordersList"), $("itemDescription"));
  $("ordersList").addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const order = orders.find((candidate) => candidate.id === button.dataset.id);
    if (!order) return;
    if (button.dataset.action === "json") {
      currentOrder = order;
      $("jsonTitle").textContent = orderLabel(order);
      $("jsonContent").textContent = JSON.stringify(order, null, 2);
      $("jsonDialog").showModal();
      return;
    }
    if (button.dataset.action === "status" && button.dataset.status !== order.status) {
      pendingStatus = { order, status: button.dataset.status };
      $("statusType").value = order.tipo_documento;
      $("statusNumber").value = order.AF;
      $("statusDocumentError").textContent = "";
      $("statusDialog").showModal();
    }
  });
  $("statusDocumentForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!pendingStatus) return;
    const button = event.currentTarget.querySelector('button[type="submit"]');
    button.disabled = true;
    $("closeStatusDialog").disabled = true;
    $("statusDocumentError").textContent = "";
    try {
      await changeStatus(pendingStatus.order, pendingStatus.status, { tipo_documento: $("statusType").value, AF: $("statusNumber").value.trim() });
      $("statusDialog").close();
    } catch (error) {
      $("statusDocumentError").textContent = error.message;
    } finally {
      button.disabled = false;
      $("closeStatusDialog").disabled = false;
    }
  });
  $("closeStatusDialog").addEventListener("click", () => $("statusDialog").close());
  $("statusDialog").addEventListener("cancel", (event) => {
    if ($("closeStatusDialog").disabled) event.preventDefault();
  });
  $("statusDialog").addEventListener("close", () => { pendingStatus = null; });
  $("closeJson").addEventListener("click", () => $("jsonDialog").close());
  $("downloadJsonBtn").addEventListener("click", () => {
    if (currentOrder) downloadOrder(currentOrder);
  });
  load();
})();
