(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { loadOrders, request, setStatus, orderIdentifier, money } = window.OrderData;
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  const formatQuantity = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format;
  const localDate = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const overdue = (order) => order.status === "em aberto" && order.data_entrega && order.data_entrega < localDate();
  const active = (order) => !order.pedidoPai && Boolean(order.tenderId) && ["pendente", "em aberto"].includes(order.status);
  let orders = [];
  let tenders = [];
  let role = "";
  let selectedTender = "";
  let selectedStatus = "";
  let pendingOrder = null;
  let loadSequence = 0;
  let saving = false;

  const tenderName = (id) => {
    const tender = tenders.find((entry) => entry.id === id);
    if (tender) return [tender.number, tender.name].filter(Boolean).join(" - ");
    return orders.find((order) => order.tenderId === id)?.tenderName || `Pregão ${id}`;
  };
  const matchesStatus = (order) => !selectedStatus ||
    (selectedStatus === "atrasado" ? overdue(order) : order.status === selectedStatus);
  const renderFilters = () => {
    const ids = [...new Set(orders.filter(active).map((order) => order.tenderId))];
    ids.sort((a, b) => tenderName(a).localeCompare(tenderName(b), "pt-BR"));
    if (!ids.includes(selectedTender)) selectedTender = ids[0] || "";
    $("tenderFilters").innerHTML = ids.map((id) =>
      `<button type="button" class="pill-btn${id === selectedTender ? " active" : ""}" data-tender="${escapeHtml(id)}" aria-pressed="${id === selectedTender}">${escapeHtml(tenderName(id))}</button>`
    ).join("");
    $("statusFilters").querySelectorAll(".pill-btn").forEach((button) => {
      const selected = button.dataset.status === selectedStatus;
      button.classList.toggle("active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
  };
  const itemKey = (item, order, index) => {
    if (item.tenderItemId) return `tender:${item.tenderItemId}`;
    if (item.catalogItemId && item.lot && item.number) return `legacy:${item.catalogItemId}:${item.lot}:${item.number}`;
    return `order:${order.id}:${index}`;
  };
  const buildGroups = (filtered) => {
    const departments = new Map();
    const suppliers = new Map();
    for (const order of filtered) {
      const departmentId = order.departmentId || "";
      departments.set(departmentId, order.departmentName || "Departamento não informado");
      const supplierId = order.codigo_fornecedor || `order:${order.id}`;
      if (!suppliers.has(supplierId)) suppliers.set(supplierId, { name: order.fornecedor || "Fornecedor não informado", items: new Map() });
      const supplier = suppliers.get(supplierId);
      order.itens.forEach((item, index) => {
        const key = itemKey(item, order, index);
        if (!supplier.items.has(key)) supplier.items.set(key, {
          description: item.descricao, fullDescription: item.fullDescription || item.descricao, unit: item.unidade || "",
          lots: new Set(), numbers: new Set(), prices: new Map(), total: 0, quantities: new Map(), orders: new Map()
        });
        const group = supplier.items.get(key);
        group.lots.add(item.lot ?? item.lote ?? "—");
        group.numbers.add(item.number ?? item.numero ?? "—");
        group.prices.set(order.id, item.valor_unitario);
        group.total += item.quantidade;
        group.quantities.set(departmentId, (group.quantities.get(departmentId) || 0) + item.quantidade);
        group.orders.set(order.id, order);
      });
    }
    return {
      departments: [...departments].sort((a, b) => a[1].localeCompare(b[1], "pt-BR")),
      suppliers: [...suppliers.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
    };
  };
  const renderTable = () => {
    renderFilters();
    $("tableTenderTitle").textContent = selectedTender ? tenderName(selectedTender) : "Nenhum pregão disponível";
    const filtered = orders.filter((order) => active(order) && order.tenderId === selectedTender && matchesStatus(order));
    if (!filtered.length) {
      $("tableResults").innerHTML = `<div class="empty-state"><strong>${selectedTender
        ? "Nenhum pedido ativo corresponde ao filtro selecionado."
        : "Nenhum pedido ativo de pregão disponível."}</strong></div>`;
      return;
    }
    const { departments, suppliers } = buildGroups(filtered);
    $("tableResults").innerHTML = suppliers.map((supplier) => {
      const rows = [...supplier.items.values()].sort((a, b) =>
        String([...a.lots][0]).localeCompare(String([...b.lots][0]), "pt-BR", { numeric: true }) ||
        String([...a.numbers][0]).localeCompare(String([...b.numbers][0]), "pt-BR", { numeric: true }) ||
        a.description.localeCompare(b.description, "pt-BR"));
      return `<section class="table-supplier"><h3>${escapeHtml(supplier.name)}</h3><div class="table-scroll">
        <table class="items-table consolidated-table">
          <thead><tr><th>Lote</th><th>Item</th><th>Descrição resumida</th><th>Qtd. pedido</th><th>Preço unitário</th><th>Desdobro</th>
          ${departments.map(([, name]) => `<th>${escapeHtml(name)}</th>`).join("")}<th>AF/OS por pedido</th></tr></thead>
          <tbody>${rows.map((row) => {
            const orderEntries = [...row.orders.values()];
            const distinctPrices = new Set(row.prices.values());
            const price = distinctPrices.size === 1
              ? escapeHtml(money([...distinctPrices][0]))
              : [...row.prices].map(([id, value]) => `${escapeHtml(id)}: ${escapeHtml(money(value))}`).join("<br>");
            const desdobros = orderEntries.map((order) =>
              `<div>${escapeHtml(order.id)}: ${order.desdobros?.length ? escapeHtml(order.desdobros.join(", ")) : "Não informado"}</div>`).join("");
            const actions = orderEntries.map((order) => {
              const label = escapeHtml(orderIdentifier(order));
              const document = order.AF && order.tipo_documento ? `${escapeHtml(order.tipo_documento)} ${escapeHtml(order.AF)}` : "Não informada";
              const link = `<a href="pedido.html?id=${encodeURIComponent(orderIdentifier(order))}">${label}</a>`;
              return `<div>${link}: ${document}${order.status === "pendente" && ["comprador", "administrador"].includes(role)
                ? ` <button type="button" class="btn btn-secondary btn-small" data-action="release" data-id="${escapeHtml(order.id)}">Informar AF/OS</button>`
                : ""}</div>`;
            }).join("");
            return `<tr>
              <td><span class="tender-item-value">${escapeHtml([...row.lots].join(" / "))}</span></td>
              <td><span class="tender-item-value">${escapeHtml([...row.numbers].join(" / "))}</span></td>
              <td><div class="requested-item-summary"><span>${escapeHtml(row.description)}</span><button type="button" class="item-info" data-action="description" data-description="${escapeHtml(row.fullDescription)}" aria-label="Descrição completa de ${escapeHtml(row.description)}">i</button></div>${row.unit ? `<span class="requested-item-unit">${escapeHtml(row.unit)}</span>` : ""}</td>
              <td><span class="tender-item-value">${escapeHtml(formatQuantity(row.total))}</span></td>
              <td><span class="tender-item-value">${price}</span></td>
              <td><div class="table-order-entries">${desdobros}</div></td>
              ${departments.map(([id]) => `<td><span class="tender-item-value">${row.quantities.has(id) ? escapeHtml(formatQuantity(row.quantities.get(id))) : "—"}</span></td>`).join("")}
              <td><div class="table-order-entries">${actions}</div></td>
            </tr>`;
          }).join("")}</tbody>
        </table></div></section>`;
    }).join("");
  };
  const clearData = () => {
    orders = [];
    tenders = [];
    role = "";
    selectedTender = "";
    if ($("tableDescriptionDialog").open) $("tableDescriptionDialog").close();
    if ($("tableStatusDialog").open) $("tableStatusDialog").close();
    $("tableDescriptionText").textContent = "";
    $("tableContent").hidden = true;
    $("tableResults").replaceChildren();
    $("tenderFilters").replaceChildren();
  };
  const refresh = async (message = "") => {
    const sequence = ++loadSequence;
    if (!sessionStorage.getItem("kova_token")) {
      clearData();
      $("tableStatus").textContent = "Entre com uma conta de solicitador ou comprador para acessar a tabela.";
      return;
    }
    try {
      const user = await request("/api/me", { auth: true });
      if (sequence !== loadSequence) return;
      if (!["solicitador", "comprador", "administrador"].includes(user.role)) {
        clearData();
        $("tableStatus").textContent = "Somente solicitadores e compradores podem acessar esta tabela.";
        return;
      }
      const [loadedOrders, loadedTenders] = await Promise.all([loadOrders(), request("/api/tenders", { auth: true })]);
      if (sequence !== loadSequence || !sessionStorage.getItem("kova_token")) return;
      if (!Array.isArray(loadedTenders)) throw new Error("A API retornou uma lista de pregões inválida.");
      orders = loadedOrders;
      tenders = loadedTenders;
      role = user.role;
      renderTable();
      $("tableContent").hidden = false;
      $("tableStatus").textContent = message;
    } catch (error) {
      if (sequence !== loadSequence) return;
      clearData();
      $("tableStatus").textContent = message
        ? `${message} Não foi possível atualizar a tabela: ${error.message}`
        : `Não foi possível carregar a tabela: ${error.message}`;
    }
  };
  $("tenderFilters").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-tender]");
    if (!button) return;
    selectedTender = button.dataset.tender;
    renderTable();
  });
  $("statusFilters").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-status]");
    if (!button) return;
    selectedStatus = button.dataset.status;
    renderTable();
  });
  $("tableResults").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    if (button.dataset.action === "description") {
      $("tableDescriptionText").textContent = button.dataset.description;
      $("tableDescriptionDialog").showModal();
    } else if (button.dataset.action === "release" && ["comprador", "administrador"].includes(role)) {
      const order = orders.find((entry) => entry.id === button.dataset.id && entry.status === "pendente");
      if (!order) return;
      pendingOrder = order;
      $("tableStatusType").value = order.tipo_documento;
      $("tableStatusNumber").value = order.AF;
      $("tableStatusError").textContent = "";
      $("tableStatusDialog").showModal();
    }
  });
  $("closeTableDescription").addEventListener("click", () => $("tableDescriptionDialog").close());
  $("closeTableStatus").addEventListener("click", () => { if (!saving) $("tableStatusDialog").close(); });
  $("tableStatusDialog").addEventListener("cancel", (event) => { if (saving) event.preventDefault(); });
  $("tableStatusDialog").addEventListener("close", () => { pendingOrder = null; });
  $("tableStatusForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!pendingOrder || saving) return;
    const order = pendingOrder;
    const button = event.currentTarget.querySelector('button[type="submit"]');
    saving = true;
    button.disabled = true;
    $("closeTableStatus").disabled = true;
    $("tableStatusError").textContent = "";
    try {
      await setStatus(order, "em aberto", { tipo_documento: $("tableStatusType").value, AF: $("tableStatusNumber").value.trim() });
      $("tableStatusDialog").close();
      await refresh(`Pedido ${order.id} liberado com AF/OS.`);
    } catch (error) {
      $("tableStatusError").textContent = error.message;
    } finally {
      saving = false;
      button.disabled = false;
      $("closeTableStatus").disabled = false;
    }
  });
  window.addEventListener("authchange", () => {
    clearData();
    refresh();
  });
  window.addEventListener("focus", () => {
    if (!$("tableStatusDialog").open && !$("tableDescriptionDialog").open && !saving) refresh();
  });
  refresh();
})();
