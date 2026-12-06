(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { loadOrders, request, setStatus, orderIdentifier, money, estimateDeadline, formatDate } = window.OrderData;
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  const formatQuantity = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format;
  const localDate = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const hasValidDeadline = (order) => order.data_entrega && formatDate(order.data_entrega) !== "Data inválida";
  const overdue = (order) => order.status === "em aberto" && hasValidDeadline(order) && order.data_entrega < localDate();
  const active = (order) => !order.pedidoPai && Boolean(order.tenderId) && ["pendente", "em aberto"].includes(order.status);
  let orders = [];
  let tenders = [];
  let role = "";
  let selectedTender = "";
  let selectedStatus = "";
  let selectedMode = "editable";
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
    $("tableModes").querySelectorAll(".pill-btn").forEach((button) => {
      const selected = button.dataset.mode === selectedMode;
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
      const supplierId = selectedMode === "condensed" ? "" : order.codigo_fornecedor || `order:${order.id}`;
      if (!suppliers.has(supplierId)) suppliers.set(supplierId, { name: order.fornecedor || "Fornecedor não informado", items: new Map(), totals: new Map(), orders: new Map() });
      const supplier = suppliers.get(supplierId);
      if (!supplier.orders.has(departmentId)) supplier.orders.set(departmentId, new Map());
      supplier.orders.get(departmentId).set(order.id, order);
      order.itens.forEach((item, index) => {
        const key = itemKey(item, order, index);
        if (!supplier.items.has(key)) supplier.items.set(key, {
          description: item.descricao, fullDescription: item.fullDescription || item.descricao, unit: item.unidade || "",
          lots: new Set(), numbers: new Set(), prices: new Map(), total: 0, quantities: new Map()
        });
        const group = supplier.items.get(key);
        group.lots.add(item.lot ?? item.lote ?? "—");
        group.numbers.add(item.number ?? item.numero ?? "—");
        group.prices.set(order.id, item.valor_unitario);
        group.total += item.quantidade;
        if (!group.quantities.has(departmentId)) group.quantities.set(departmentId, []);
        group.quantities.get(departmentId).push({ quantity: item.quantidade, desdobros: order.desdobros || [] });
        const cents = Math.round(Number((item.quantidade * item.valor_unitario).toFixed(2)) * 100);
        supplier.totals.set(departmentId, (supplier.totals.get(departmentId) || 0) + cents);
      });
    }
    return {
      departments: [...departments].sort((a, b) => a[1].localeCompare(b[1], "pt-BR")),
      suppliers: [...suppliers.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
    };
  };
  const renderOrderAction = (order) => {
    const identifier = orderIdentifier(order);
    const documentIdentifier = /^(\d{4})-(AF|OS)-(\d+)$/.exec(identifier);
    const label = escapeHtml(documentIdentifier
      ? `${documentIdentifier[2]} ${documentIdentifier[3]}`
      : identifier);
    const document = order.AF && order.tipo_documento ? `${escapeHtml(order.tipo_documento)} ${escapeHtml(order.AF)}` : "Não informada";
    const link = documentIdentifier
      ? `<a class="table-document-link" href="pedido.html?id=${encodeURIComponent(identifier)}" aria-label="Abrir ${label} de ${documentIdentifier[1]}"><span aria-hidden="true">🔗</span> ${label}</a>`
      : `<a href="pedido.html?id=${encodeURIComponent(identifier)}">${label}</a>`;
    if (order.status === "pendente" && !["comprador", "administrador"].includes(role)) {
      return `<div>${document}</div>`;
    }
    if (order.status !== "pendente") {
      const deadlineClass = hasValidDeadline(order) ? (overdue(order) ? " overdue" : " on-time") : "";
      const deadline = formatDate(order.data_entrega);
      const deadlineLabel = `Prazo de entrega: ${deadline}${overdue(order) ? " · Atrasado" : ""}`;
      return `<div class="table-order-entry">${link}${documentIdentifier ? "" : `: ${document}`}
        <span class="deadline-pill${deadlineClass}" aria-label="${escapeHtml(deadlineLabel)}">${escapeHtml(deadline)}</span></div>`;
    }
    const type = ["AF", "OS"].includes(order.tipo_documento)
      ? `<span>${escapeHtml(order.tipo_documento)}</span>`
      : `<select name="type" aria-label="Tipo de documento do pedido ${label}" required><option value="">AF/OS</option><option value="AF">AF</option><option value="OS">OS</option></select>`;
    return `<form class="table-release" data-id="${escapeHtml(order.id)}"><div class="table-release-fields">${type}
      <input name="number" type="text" inputmode="numeric" pattern="[0-9]+" maxlength="80" required aria-label="Número da AF/OS do pedido ${label}">
      <button type="submit" class="btn btn-secondary btn-small" aria-label="Confirmar AF/OS do pedido ${label}" title="Confirmar AF/OS">✅</button></div><span class="error table-release-error" role="alert"></span></form>`;
  };
  const renderTable = () => {
    $("tableDescription").hidden = true;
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
      const overdueDepartments = new Set(selectedMode === "editable"
        ? [...supplier.orders].filter(([, entries]) => [...entries.values()].some(overdue)).map(([id]) => id)
        : []);
      const departmentClass = (id) => overdueDepartments.has(id) ? ' class="table-department-overdue"' : "";
      const rows = [...supplier.items.values()].sort((a, b) =>
        String([...a.lots][0]).localeCompare(String([...b.lots][0]), "pt-BR", { numeric: selectedMode !== "condensed" }) ||
        String([...a.numbers][0]).localeCompare(String([...b.numbers][0]), "pt-BR", { numeric: selectedMode !== "condensed" }) ||
        a.description.localeCompare(b.description, "pt-BR"));
      return `<section class="table-supplier">${selectedMode === "editable" ? `<h3>${escapeHtml(supplier.name)}</h3>` : ""}<div class="table-scroll">
        <table class="items-table consolidated-table">
          <thead><tr><th>Lote</th><th>Item</th><th>Descrição resumida</th><th>Qtd. pedido</th><th>Preço unitário</th>
          ${departments.map(([id, name]) => `<th${departmentClass(id)}>${escapeHtml(name)}</th>`).join("")}</tr></thead>
          <tbody>${rows.map((row) => {
            const distinctPrices = new Set(row.prices.values());
            const price = distinctPrices.size === 1
              ? escapeHtml(money([...distinctPrices][0]))
              : [...row.prices].map(([id, value]) => `${escapeHtml(id)}: ${escapeHtml(money(value))}`).join("<br>");
            return `<tr>
              <td><span class="tender-item-value">${escapeHtml([...row.lots].join(" / "))}</span></td>
              <td><span class="tender-item-value">${escapeHtml([...row.numbers].join(" / "))}</span></td>
              <td><div class="requested-item-summary"><span>${escapeHtml(row.description)}</span><button type="button" class="item-info" data-description="${escapeHtml(row.fullDescription)}" aria-label="Descrição completa de ${escapeHtml(row.description)}" aria-describedby="tableDescription">i</button></div>${row.unit ? `<span class="requested-item-unit">${escapeHtml(row.unit)}</span>` : ""}</td>
              <td><span class="tender-item-value">${escapeHtml(formatQuantity(row.total))}</span></td>
              <td><span class="tender-item-value">${price}</span></td>
              ${departments.map(([id]) => `<td${departmentClass(id)}><div class="table-department-quantities">${row.quantities.has(id)
                ? row.quantities.get(id).map((entry) => `<span class="tender-item-value">${escapeHtml(formatQuantity(entry.quantity))}${entry.desdobros.length ? ` <span class="table-desdobro">${escapeHtml(`(${entry.desdobros.join(", ")})`)}</span>` : ""}</span>`).join("")
                : `<span class="tender-item-value">—</span>`}</div></td>`).join("")}
            </tr>`;
          }).join("")}</tbody>
          <tfoot><tr><th colspan="5" scope="row">Total por departamento</th>${departments.map(([id]) =>
            `<td${departmentClass(id)}><div class="table-department-total">${escapeHtml(money((supplier.totals.get(id) || 0) / 100))}
              ${selectedMode === "editable" ? `<div class="table-order-entries">${[...(supplier.orders.get(id)?.values() || [])].map(renderOrderAction).join("")}</div>` : ""}</div></td>`).join("")}</tr></tfoot>
        </table></div></section>`;
    }).join("");
  };
  const clearData = () => {
    orders = [];
    tenders = [];
    role = "";
    selectedTender = "";
    $("tableDescription").hidden = true;
    $("tableDescription").textContent = "";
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
  $("tableModes").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-mode]");
    if (!button || !["editable", "condensed"].includes(button.dataset.mode)) return;
    selectedMode = button.dataset.mode;
    renderTable();
  });
  const synchronizedScrollPositions = new WeakMap();
  $("tableResults").addEventListener("scroll", (event) => {
    const source = event.target;
    if (selectedMode !== "editable" || !source.matches(".table-supplier > .table-scroll")) return;
    const position = source.scrollLeft;
    // Ignore programmatic scroll events, including positions clamped by shorter tables.
    if (synchronizedScrollPositions.get(source) === position) return;
    synchronizedScrollPositions.delete(source);
    $("tableResults").querySelectorAll(".table-supplier > .table-scroll").forEach((target) => {
      if (target === source) return;
      const previous = target.scrollLeft;
      target.scrollLeft = position;
      if (target.scrollLeft !== previous) synchronizedScrollPositions.set(target, target.scrollLeft);
    });
  }, true);
  const showDescription = (button) => {
    const detail = $("tableDescription");
    const bounds = button.getBoundingClientRect();
    detail.textContent = button.dataset.description;
    detail.hidden = false;
    const width = detail.offsetWidth;
    const height = detail.offsetHeight;
    detail.style.left = `${Math.max(8, Math.min(bounds.left, window.innerWidth - width - 8))}px`;
    detail.style.top = `${Math.max(8, Math.min(bounds.bottom + 8, window.innerHeight - height - 8))}px`;
  };
  $("tableResults").addEventListener("pointerover", (event) => {
    const button = event.target.closest("button[data-description]");
    if (button) showDescription(button);
  });
  $("tableResults").addEventListener("pointerout", (event) => {
    if (event.target.closest("button[data-description]")) $("tableDescription").hidden = true;
  });
  $("tableResults").addEventListener("focusin", (event) => {
    const button = event.target.closest("button[data-description]");
    if (button) showDescription(button);
  });
  $("tableResults").addEventListener("focusout", (event) => {
    if (event.target.closest("button[data-description]")) $("tableDescription").hidden = true;
  });
  $("tableResults").addEventListener("submit", async (event) => {
    const form = event.target.closest("form.table-release");
    if (!form) return;
    event.preventDefault();
    if (saving || selectedMode !== "editable" || !["comprador", "administrador"].includes(role)) return;
    let order = orders.find((entry) => entry.id === form.dataset.id && entry.status === "pendente");
    const error = form.querySelector(".table-release-error");
    if (!order) {
      error.textContent = "Pedido indisponível. Atualize a página.";
      return;
    }
    const number = form.elements.number.value.trim();
    const type = form.elements.type ? form.elements.type.value : order.tipo_documento;
    if (!/^\d+$/.test(number) || !["AF", "OS"].includes(type)) {
      error.textContent = "Informe o tipo e um número de AF/OS válido.";
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    saving = true;
    button.disabled = true;
    error.textContent = "";
    try {
      const deadline = estimateDeadline(localDate());
      const updated = await setStatus(order, "em aberto", { tipo_documento: type, AF: number, data_entrega: deadline });
      const message = updated.data_entrega === deadline
        ? `Pedido ${order.id} liberado com AF/OS e prazo atualizado.`
        : `Pedido ${order.id} liberado, mas o prazo não foi atualizado. Atualize a API e corrija o prazo na edição do pedido.`;
      await refresh(message);
    } catch (failure) {
      error.textContent = failure.message;
    } finally {
      saving = false;
      button.disabled = false;
    }
  });
  window.addEventListener("authchange", () => {
    clearData();
    refresh();
  });
  window.addEventListener("focus", () => {
    if (!saving && !document.activeElement?.closest?.("form.table-release")) refresh();
  });
  refresh();
})();
