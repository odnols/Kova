(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { loadOrders, request, setStatus, displayOrderLabel, orderIdentifier, completionDate, matchesOrderIdentifier, shortItemDescription, formatDate, bindDescriptionTooltip } = window.OrderData;
  const requestedId = new URLSearchParams(location.search).get("id");
  const role = sessionStorage.getItem("kova_role");
  let order;
  let cancellationFiles = [];
  let exemptionFiles = [];
  let suppliers = [];
  let supplierRefreshSequence = 0;
  let formalizationDraft = { itens: [], documentos: [] };
  let formalizationBusy = false;
  let movingItemCodigo = null;
  const selectedFormalizationItems = new Set();
  let following = false;
  let followSequence = 0;
  let deliveryMapKey = "";
  let activeDetailTab = "items";
  let detailTabsEnabled = false;
  let catalogDescriptions = new Map();
  const hideDeliveryDescription = bindDescriptionTooltip($("deliveryItems"), $("deliveryItemDescription"));
  const hideExemptionDescription = bindDescriptionTooltip($("exemptionItems"), $("deliveryItemDescription"));
  const hideOrderDescription = bindDescriptionTooltip($("orderItems"), $("deliveryItemDescription"));
  const desdobroFields = window.OrderData.bindDesdobroFields(
    $("formalizationAFDesdobro"), $("formalizationAFAdditionalDesdobros"), $("formalizationAFAddDesdobro"));
  const formalizationDesdobrosOS = window.OrderData.bindDesdobroFields(
    $("formalizationOSDesdobro"), $("formalizationOSAdditionalDesdobros"), $("formalizationOSAddDesdobro"));
  const path = () => `/api/orders/${encodeURIComponent(order.id)}`;
  const showError = (error) => { $("detailsError").textContent = error.message; };
  const openPdf = async (button, url) => {
    $("detailsError").textContent = "";
    const preview = window.open("", "_blank");
    if (!preview) {
      showError(new Error("Permita janelas pop-up para visualizar o documento."));
      return;
    }
    preview.opener = null;
    button.disabled = true;
    let objectUrl;
    try {
      const blob = await request(url, { auth: true, blob: true });
      if (preview.closed) throw new Error("A aba de visualização foi fechada antes de carregar o documento.");
      objectUrl = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
      preview.location.href = objectUrl;
      const timer = setInterval(() => {
        if (preview.closed) {
          clearInterval(timer);
          URL.revokeObjectURL(objectUrl);
        }
      }, 1000);
    } catch (error) {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      preview.close();
      showError(error);
    } finally { button.disabled = false; }
  };
  const supplierShare = window.OrderData.bindSupplierShare({
    button: $("supplierShareLink"), status: $("supplierShareStatus"), fallback: $("supplierShareFallback"),
    input: $("supplierShareUrl"), request, onError: showError
  });
  const setFollowing = (value) => {
    following = value;
    $("followOrder").textContent = value ? "🔕 Não acompanhar" : "🔔 Acompanhar";
    $("followOrder").setAttribute("aria-pressed", String(value));
    $("followOrder").disabled = false;
    $("followOrder").classList.remove("hidden");
  };
  const refreshFollowing = async () => {
    const sequence = ++followSequence;
    const result = await request(`${path()}/follow`, { auth: true });
    if (sequence === followSequence) setFollowing(result.following);
  };
  $("followOrder").addEventListener("click", async () => {
    const sequence = ++followSequence;
    $("followOrder").disabled = true;
    try {
      const result = await request(`${path()}/follow`, { method: "PUT", auth: true, body: JSON.stringify({ following: !following }) });
      if (sequence === followSequence) {
        setFollowing(result.following);
        window.dispatchEvent(new Event("notificationchange"));
      }
    } catch (error) {
      if (sequence === followSequence) { $("followOrder").disabled = false; showError(error); }
    }
  });
  const updateStatusFields = () => {
    const needed = $("orderStatus").value === "em aberto" && order.status !== "em aberto";
    const cancelling = $("orderStatus").value === "cancelado";
    $("statusDocumentFields").classList.toggle("hidden", !needed);
    $("statusDocumentType").required = needed;
    $("statusDocumentNumber").required = needed;
    $("cancellationDateField").classList.toggle("hidden", !cancelling);
    $("cancellationDate").required = cancelling;
  };
  const renderOrderItems = () => {
    const list = $("orderItems");
    list.replaceChildren();
    order.itens.forEach((item) => {
      const row = document.createElement("tr");
      const addCell = (value) => {
        const cell = document.createElement("td");
        const field = document.createElement("span");
        field.className = "tender-item-value";
        field.textContent = value == null || value === "" ? "—" : String(value);
        cell.appendChild(field);
        row.appendChild(cell);
      };
      addCell(item.lot ?? item.lote);
      addCell(item.number ?? item.numero);
      const description = document.createElement("td");
      const summary = document.createElement("div");
      summary.className = "supplier-item-description";
      const name = document.createElement("span");
      name.className = "tender-item-value";
      name.textContent = shortItemDescription(item.descricao);
      const info = document.createElement("button");
      info.type = "button";
      info.className = "tender-description-info";
      info.dataset.description = item.fullDescription || catalogDescriptions.get(item.catalogItemId) || item.descricao;
      info.dataset.unit = item.unidade || "";
      info.setAttribute("aria-label", `Descrição completa de ${item.descricao}`);
      info.setAttribute("aria-describedby", "deliveryItemDescription");
      info.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></svg>';
      summary.append(name, info);
      description.appendChild(summary);
      row.appendChild(description);
      addCell(item.unidade);
      addCell(`${item.quantidade}${item.quantidade_cancelada ? ` (cancelado: ${item.quantidade_cancelada})` : ""}`);
      addCell(item.quantidade_entregue);
      addCell(window.OrderData.money(item.valor_unitario));
      addCell(window.OrderData.money(item.valor_total ??
        (item.quantidade - (item.quantidade_cancelada || 0)) * item.valor_unitario));
      list.appendChild(row);
    });
  };
  const renderDeliveryMap = () => {
    if (detailTabsEnabled && activeDetailTab !== "info") return;
    const pickupLocation = order.pickupRequired ? order.pickupLocation : null;
    if (order.origem !== "dispensa" && !Object.hasOwn(order, "deliveryLocation") && !pickupLocation) return;
    const location = pickupLocation ? {
      name: pickupLocation.name,
      description: window.OrderData.pickupLocationDescription(pickupLocation)
    } : order.deliveryLocation;
    const title = pickupLocation ? "Local de retirada" : "Local de entrega";
    const mapKey = JSON.stringify([title, location || null]);
    if (deliveryMapKey !== mapKey) {
      deliveryMapKey = mapKey;
      window.DeliveryMap.render($("deliveryMap"), location, title);
    }
  };
  const detailTabs = [
    { name: "items", tab: "detailItemsTab", pane: "orderItemsPane" },
    { name: "info", tab: "detailInfoTab", pane: "orderInfoPane" }
  ];
  const showDetailTab = (name) => {
    activeDetailTab = name;
    detailTabs.forEach((entry) => {
      const selected = entry.name === name;
      $(entry.tab).setAttribute("aria-selected", String(selected));
      $(entry.tab).tabIndex = selected ? 0 : -1;
      $(entry.pane).classList.toggle("hidden", !selected);
    });
    hideDeliveryDescription();
    hideExemptionDescription();
    hideOrderDescription();
    if (order && name === "info") renderDeliveryMap();
  };
  detailTabs.forEach((entry, index) => {
    $(entry.tab).addEventListener("click", () => showDetailTab(entry.name));
    $(entry.tab).addEventListener("keydown", (event) => {
      let next;
      if (event.key === "ArrowRight") next = (index + 1) % detailTabs.length;
      else if (event.key === "ArrowLeft") next = (index + detailTabs.length - 1) % detailTabs.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = detailTabs.length - 1;
      else return;
      event.preventDefault();
      showDetailTab(detailTabs[next].name);
      $(detailTabs[next].tab).focus();
    });
  });
  const configureDetailTabs = (enabled) => {
    detailTabsEnabled = enabled;
    $("detailTabs").classList.toggle("hidden", !enabled);
    $("detailLayout").classList.toggle("tabbed-detail-layout", enabled);
    detailTabs.forEach((entry) => {
      const pane = $(entry.pane);
      if (enabled) {
        pane.setAttribute("role", "tabpanel");
        pane.setAttribute("aria-labelledby", entry.tab);
        pane.setAttribute("tabindex", "0");
      } else {
        pane.classList.remove("hidden");
        pane.removeAttribute("role");
        pane.removeAttribute("aria-labelledby");
        pane.removeAttribute("tabindex");
      }
    });
    if (enabled) showDetailTab(activeDetailTab);
  };
  const render = () => {
    hideDeliveryDescription();
    hideExemptionDescription();
    hideOrderDescription();
    const editable = ["comprador", "administrador"].includes(role) && order.identificado && !order.pedidoPai;
    $("editOrderLink").classList.toggle("hidden", !editable);
    if (editable) $("editOrderLink").href = `criar.html?id=${encodeURIComponent(order.id)}`;
    $("editOrderLabel").textContent = `Editar ${["AF", "OS"].includes(order.tipo_documento) ? order.tipo_documento : "AF/OS"}`;
    const deletableExemption = ["comprador", "administrador"].includes(role) &&
      order.origem === "dispensa" && order.status === "aprovado";
    $("deleteApprovedExemption").classList.toggle("hidden", !deletableExemption);
    const canEditExemptionTitle = ["comprador", "administrador"].includes(role) &&
      (order.origem === "dispensa" || Boolean(order.dispensaId));
    $("exemptionTitleForm").classList.toggle("hidden", !canEditExemptionTitle);
    $("exemptionTitle").value = order.titulo || "";
    renderDeliveryMap();
    $("orderTitle").textContent = displayOrderLabel(order);
    $("orderItemsTitle").textContent = ["AF", "OS"].includes(order.tipo_documento)
      ? `Itens da ${order.tipo_documento}` : "Itens do pedido";
    
    supplierShare.render(order);
    
    const url = new URL(location.href);
    url.searchParams.set("id", orderIdentifier(order));
    history.replaceState(null, "", url);
    
    const localDate = () => {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    };
    const deadline = formatDate(order.data_entrega);
    const hasDeadline = order.data_entrega && deadline !== "Data inválida";
    const isOverdue = order.status === "em aberto" && hasDeadline && order.data_entrega < localDate();
    const isOnTime = order.status === "em aberto" && hasDeadline && order.data_entrega >= localDate();
    const completed = order.status === "concluido";
    const cancelled = order.status === "cancelado";
    $("cancelledOrderNotice").classList.toggle("hidden", !cancelled);
    const completedAt = completed ? completionDate(order) : "";
    
    const descriptionParts = [order.titulo || order.descricao, order.origem === "dispensa" ? "Dispensa de licitação" : order.fornecedor,
      completed ? `Finalizado em: ${completedAt ? formatDate(completedAt) : "Não informado"}`
        : cancelled ? `Cancelado em: ${order.cancelledAt ? formatDate(order.cancelledAt) : "Não informado"}` : deadline];
    $("orderDescription").replaceChildren();
    descriptionParts.forEach((value, index) => {
      if (index === 1) {
        const separator = document.createElement("span");
        separator.textContent = " · ";
        $("orderDescription").appendChild(separator);
      }
      const part = document.createElement("span");
      part.textContent = value || "";
      if (index === 0) part.className = "order-detail-value";
      if (index === 2) part.className = completed ? "status-pill concluido completion-date-pill"
        : cancelled ? "status-pill cancelado cancellation-date-pill"
          : `deadline-pill${isOverdue ? " overdue" : isOnTime ? " on-time" : ""}`;
      if (index === 2) {
        const row = document.createElement("span");
        row.className = "order-detail-date";
        row.appendChild(part);
        $("orderDescription").appendChild(row);
      } else {
        $("orderDescription").appendChild(part);
      }
    });
    $("orderDepartmentLabel").textContent = "Departamento: ";
    $("orderDepartmentValue").textContent = order.departmentName || "";
    $("orderDepartment").hidden = !order.departmentName;
    $("orderDesdobrosLabel").textContent = `Desdobro${order.desdobros?.length > 1 ? "s" : ""}: `;
    $("orderDesdobrosValue").textContent = order.desdobros?.length ? order.desdobros.join(", ") : "Não informado";
    $("deadline").value = order.data_entrega;
    $("orderStatus").value = order.status;
    $("orderStatus").querySelector('option[value="concluido"]').disabled = ["pendente", "indeferido", "cancelado"].includes(order.status);
    $("orderStatus").querySelector('option[value="indeferido"]').disabled = !["pendente", "em aberto", "indeferido"].includes(order.status);
    const canCancel = order.identificado && ["AF", "OS"].includes(order.tipo_documento) && order.status !== "pendente";
    const cancelledOption = $("orderStatus").querySelector('option[value="cancelado"]');
    cancelledOption.hidden = !canCancel && order.status !== "cancelado";
    cancelledOption.disabled = !canCancel && order.status !== "cancelado";
    $("cancellationDate").value = order.cancelledAt || "";
    $("statusDocumentType").value = order.tipo_documento;
    $("statusDocumentNumber").value = order.AF;
    updateStatusFields();
    renderOrderItems();
    const requesterDelivery = role === "solicitador" && order.identificado &&
      ["AF", "OS"].includes(order.tipo_documento) && !order.pedidoPai;
    const canUpdateDelivery = role === "fornecedor" || requesterDelivery;
    $("deliverySection").classList.toggle("hidden", !canUpdateDelivery || order.status !== "em aberto");
    $("deliveryPriceHeader").hidden = !requesterDelivery;
    $("deliveryCancelHeader").hidden = requesterDelivery;
    if (canUpdateDelivery) {
      const items = $("deliveryItems");
      items.replaceChildren();
      order.itens.forEach((item) => {
        const row = document.createElement("tr");
        const valueCell = (value) => {
          const cell = document.createElement("td");
          const field = document.createElement("span");
          field.className = "tender-item-value";
          field.textContent = value == null || value === "" ? "—" : String(value);
          cell.appendChild(field);
          return cell;
        };
        const description = document.createElement("td");
        const summary = document.createElement("div");
        summary.className = "supplier-item-description";
        const name = document.createElement("span");
        name.className = "tender-item-value";
        name.textContent = shortItemDescription(item.descricao);
        const info = document.createElement("button");
        info.type = "button";
        info.className = "tender-description-info";
        info.dataset.description = item.fullDescription || catalogDescriptions.get(item.catalogItemId) || item.descricao;
        info.dataset.unit = item.unidade || "";
        info.setAttribute("aria-label", `Descrição completa de ${item.descricao}`);
        info.setAttribute("aria-describedby", "deliveryItemDescription");
        info.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></svg>';
        summary.append(name, info);
        description.appendChild(summary);
        const total = valueCell(`${item.quantidade}${item.quantidade_cancelada ? ` (cancelado: ${item.quantidade_cancelada})` : ""}`);
        const quantity = document.createElement("td");
        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.max = String(item.quantidade - (item.quantidade_cancelada || 0));
        input.step = "1";
        input.inputMode = "numeric";
        input.required = true;
        input.value = String(item.quantidade_entregue);
        input.dataset.codigo = String(item.codigo);
        input.setAttribute("aria-label", `Quantidade entregue: ${item.descricao}`);
        quantity.appendChild(input);
        const cancel = document.createElement("td");
        const remaining = item.quantidade - item.quantidade_entregue - (item.quantidade_cancelada || 0);
        const pending = (order.cancelamentos || []).some((entry) => entry.codigo === item.codigo && entry.status === "pendente");
        if (role === "fornecedor" && remaining > 1e-9 && !pending) {
          const type = document.createElement("select");
          type.setAttribute("aria-label", `Tipo de cancelamento: ${item.descricao}`);
          type.append(new Option("Selecione", ""), new Option("Parcial", "parcial"), new Option("Total", "total"));
          const amount = document.createElement("input");
          amount.type = "number";
          amount.min = "1";
          amount.max = String(remaining);
          amount.step = "1";
          amount.inputMode = "numeric";
          amount.placeholder = "Quantidade";
          amount.setAttribute("aria-label", `Quantidade a cancelar: ${item.descricao}`);
          amount.hidden = true;
          amount.disabled = true;
          type.addEventListener("change", () => {
            amount.hidden = type.value !== "parcial";
            amount.disabled = amount.hidden;
          });
          const button = document.createElement("button");
          button.type = "button";
          button.className = "btn btn-secondary btn-small";
          button.textContent = "Solicitar";
          button.addEventListener("click", async () => {
            $("detailsError").textContent = "";
            if (!type.value || (type.value === "parcial" && (!amount.value || !amount.validity.valid))) {
              $("detailsError").textContent = "Selecione o tipo e informe uma quantidade válida para o cancelamento parcial.";
              return;
            }
            button.disabled = true;
            try {
              order = await request(`${path()}/cancellations`, { method: "POST", auth: true, body: JSON.stringify({
                versao: order.versao, codigo: item.codigo, tipo: type.value,
                ...(type.value === "parcial" ? { quantidade: Number(amount.value) } : {})
              }) });
              render();
              $("detailsStatus").textContent = "Solicitação de cancelamento enviada para avaliação.";
            } catch (error) { showError(error); }
            finally { button.disabled = false; }
          });
          cancel.append(type, amount, button);
        } else if (role === "fornecedor") {
          cancel.textContent = pending ? "Solicitação pendente" : "Sem quantidade disponível";
        }
        row.append(valueCell(item.lot ?? item.lote), valueCell(item.number ?? item.numero), description, total, quantity);
        row.appendChild(requesterDelivery ? valueCell(window.OrderData.money(item.valor_unitario)) : cancel);
        items.appendChild(row);
      });
    }
    renderCancellations();
    if (order.origem === "dispensa") renderExemption();
    $("publicLinkSection").classList.toggle("hidden", order.origem === "dispensa" || Boolean(order.dispensaId) || !order.codigo_publico);
    if (order.codigo_publico && order.origem !== "dispensa" && !order.dispensaId) {
      const link = new URL("pedidos.html", location.href);
      link.searchParams.set("code", order.codigo_publico);
      $("publicOrderLink").href = link.href;
      $("publicOrderLink").textContent = link.href;
    }
    const list = $("detailComments");
    window.CommentUI.render(list, order.comentarios, "Nenhuma mensagem registrada.");
    refreshFollowing().catch(showError);
  };
  const configuredDesdobros = (type) => {
    const typed = order[`desdobros${type}`];
    if (typed?.length) return typed;
    if (!order.desdobrosAF?.length && !order.desdobrosOS?.length) return order.desdobros || [];
    const otherType = type === "AF" ? "OS" : "AF";
    return order.itens.some((item) => !item.formalizacaoId &&
      (item.itemType === "servico" ? "OS" : "AF") === otherType) ? [] : order.desdobros || [];
  };
  const renderExemption = () => {
    const buyer = ["comprador", "administrador"].includes(role);
    $("exemptionStatus").textContent = `Situação: ${order.status}`;
    $("exemptionDecision").classList.toggle("hidden", !buyer || order.status !== "pendente");
    $("formalizationForm").classList.toggle("hidden", !buyer || order.status !== "aprovado");
    const pendingItems = order.itens.filter((item) => !item.formalizacaoId);
    const hasAF = pendingItems.some((item) => item.itemType === "material" || item.itemType === "patrimonio");
    const hasOS = pendingItems.some((item) => item.itemType === "servico");
    const afDesdobros = configuredDesdobros("AF");
    const osDesdobros = configuredDesdobros("OS");
    $("formalizationAFGroup").hidden = !hasAF || Boolean(afDesdobros?.length);
    $("formalizationOSGroup").hidden = !hasOS || Boolean(osDesdobros?.length);
    $("formalizationAFDesdobroField").hidden = !hasAF || Boolean(afDesdobros?.length);
    $("formalizationOSDesdobroField").hidden = !hasOS || Boolean(osDesdobros?.length);
    desdobroFields.setEnabled(hasAF && !afDesdobros?.length);
    formalizationDesdobrosOS.setEnabled(hasOS && !osDesdobros?.length);
    const files = $("exemptionFiles");
    files.replaceChildren();
    const labels = { termo: "Termo de referência", reserva: "Reserva orçamentária", demanda: "Formalização de demanda" };
    for (const file of exemptionFiles) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "table-document-link";
      button.textContent = `🔗 ${labels[file.type]} — ${file.filename}`;
      button.addEventListener("click", () => openPdf(button,
        `/api/exemptions/${encodeURIComponent(order.id)}/documents/${encodeURIComponent(file.type)}`));
      files.appendChild(button);
    }
    renderExemptionItems();
    renderFormalizationSuppliers();
    const formalized = $("formalizedSuppliers");
    formalized.replaceChildren();
    const documents = new Map();
    for (const item of order.itens) {
      if (!item.formalizacaoId) continue;
      if (!documents.has(item.formalizacaoId)) documents.set(item.formalizacaoId, []);
      documents.get(item.formalizacaoId).push(item);
    }
    for (const items of documents.values()) {
      const first = items[0];
      const group = document.createElement("section");
      group.className = "formalization-document-group";
      const link = document.createElement("a");
      const identifier = first.formalizacaoIdentificador || first.formalizacaoId;
      const documentIdentifier = /^(\d{4})-(AF|OS)-(\d+)$/.exec(identifier);
      link.className = "table-document-link";
      link.href = `pedido.html?id=${encodeURIComponent(identifier)}`;
      link.textContent = `🔗 ${documentIdentifier ? `${documentIdentifier[2]} ${documentIdentifier[3]}` : identifier} - ${first.supplierName || "Fornecedor"}`;
      const list = document.createElement("ul");
      items.forEach((item) => {
        const row = document.createElement("li");
        row.textContent = item.descricao;
        list.appendChild(row);
      });
      group.append(link, list);
      formalized.appendChild(group);
    }
  };
  const documentType = (item) => item.itemType === "servico" ? "OS" : "AF";
  const draftItem = (item) => formalizationDraft.itens.find((entry) => entry.codigo === item.codigo);
  const availableDesdobros = (type) => {
    const configured = configuredDesdobros(type);
    if (configured?.length) return configured;
    const inputs = [$(`formalization${type}Desdobro`), ...$(`formalization${type}AdditionalDesdobros`).querySelectorAll("input")];
    return [...new Set(inputs.map((input) => input.value.trim()).filter((value) => /^\d+$/.test(value))
      .map(Number).filter((value) => Number.isSafeInteger(value) && value > 0))];
  };
  const renderExemptionItems = () => {
    const list = $("exemptionItems");
    list.replaceChildren();
    const editable = ["comprador", "administrador"].includes(role) && order.status === "aprovado";
    const setValue = (cell, text) => {
      const value = document.createElement("span");
      value.className = "tender-item-value";
      value.textContent = text;
      cell.replaceChildren(value);
      return value;
    };
    for (const item of order.itens) {
      const row = document.createElement("tr");
      const addCell = (text, outlined = false) => {
        const cell = document.createElement("td");
        if (outlined) {
          const value = document.createElement("span");
          value.className = "tender-item-value";
          value.textContent = text;
          cell.appendChild(value);
        } else {
          cell.textContent = text;
        }
        row.appendChild(cell);
        return cell;
      };
      addCell(String(item.lot ?? item.lote ?? "—"), true);
      addCell(String(item.number ?? item.numero ?? "—"), true);
      const description = document.createElement("div");
      description.className = "supplier-item-description";
      const name = document.createElement("span");
      name.className = "tender-item-value";
      name.textContent = shortItemDescription(item.descricao);
      const info = document.createElement("button");
      info.type = "button";
      info.className = "tender-description-info";
      info.dataset.description = item.fullDescription || catalogDescriptions.get(item.catalogItemId) || item.descricao;
      info.dataset.unit = item.unidade || "";
      info.setAttribute("aria-label", `Descrição completa de ${item.descricao}`);
      info.setAttribute("aria-describedby", "deliveryItemDescription");
      info.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></svg>';
      description.append(name, info);
      const entry = draftItem(item);
      if (editable && entry) {
        const select = document.createElement("input");
        select.type = "checkbox";
        select.className = "formalization-item-select";
        select.checked = selectedFormalizationItems.has(item.codigo);
        select.disabled = entry.fracassado;
        select.setAttribute("aria-label", `Selecionar ${item.descricao} para mover`);
        select.addEventListener("change", () => {
          if (select.checked) selectedFormalizationItems.add(item.codigo);
          else selectedFormalizationItems.delete(item.codigo);
          renderFormalizationSuppliers();
        });
        description.appendChild(select);
      }
      addCell("").appendChild(description);
      addCell(item.unidade || "—", true);
      addCell(String(item.quantidade), true);
      addCell(window.OrderData.money(item.valor_unitario), true);
      const priceCell = addCell("");
      const totalValue = setValue(addCell(""), "—");
      const statusCell = addCell("");
      if (item.formalizacaoId) {
        setValue(priceCell, window.OrderData.money(item.finalPrice));
        totalValue.textContent = window.OrderData.money(item.finalPrice * item.quantidade);
      } else if (item.fracassado) {
        setValue(priceCell, "—");
      } else if (editable && entry) {
        if (!entry.fracassado) {
          row.draggable = true;
          row.tabIndex = 0;
          row.setAttribute("aria-label", `${item.descricao}: arraste ou pressione Enter e escolha um fornecedor`);
          row.addEventListener("dragstart", (event) => {
            event.dataTransfer.setData("text/plain", String(item.codigo));
            event.dataTransfer.effectAllowed = "move";
          });
          row.addEventListener("keydown", (event) => {
            if (event.target !== row || !["Enter", " "].includes(event.key)) return;
            event.preventDefault();
            movingItemCodigo = item.codigo;
            $("detailsStatus").textContent = `Item ${item.descricao} selecionado. Pressione Enter no fornecedor desejado.`;
          });
        }
        const price = document.createElement("input");
        price.type = "number";
        price.className = "item-price";
        price.min = "0";
        price.max = "1000000000";
        price.step = "0.01";
        price.value = String(entry.preco);
        window.OrderData.bindUnitPriceInput(price);
        price.setAttribute("aria-label", `Preço final de ${item.descricao}`);
        const updatePrice = () => {
          entry.preco = price.value === "" ? null : Number(price.value);
          totalValue.textContent = price.value !== "" && price.validity.valid && Number.isFinite(entry.preco)
            ? window.OrderData.money(entry.preco * item.quantidade) : "—";
        };
        price.addEventListener("input", updatePrice);
        price.disabled = entry.fracassado;
        const priceField = document.createElement("span");
        priceField.className = `requested-price-field${entry.fracassado ? " requested-field-locked" : ""}`;
        const prefix = document.createElement("span");
        prefix.className = "requested-price-prefix";
        prefix.textContent = "R$";
        prefix.setAttribute("aria-hidden", "true");
        priceField.append(prefix, price);
        priceCell.appendChild(priceField);
        updatePrice();
        if (entry.fracassado) totalValue.textContent = "—";
      } else {
        setValue(priceCell, "—");
      }
      const status = document.createElement("label");
      status.className = "exemption-status-toggle";
      const toggle = document.createElement("input");
      toggle.type = "checkbox";
      toggle.checked = Boolean(item.fracassado || entry?.fracassado);
      toggle.disabled = !editable || !entry || Boolean(item.formalizacaoId);
      toggle.setAttribute("role", "switch");
      toggle.setAttribute("aria-label", `Fracassado: ${item.descricao}`);
      toggle.addEventListener("change", () => {
        entry.fracassado = toggle.checked;
        if (entry.fracassado) entry.supplierId = "";
        if (entry.fracassado) selectedFormalizationItems.delete(item.codigo);
        if (entry.fracassado && movingItemCodigo === item.codigo) movingItemCodigo = null;
        renderExemptionItems();
        renderFormalizationSuppliers();
      });
      const slider = document.createElement("span");
      slider.className = "exemption-status-slider";
      slider.setAttribute("aria-hidden", "true");
      status.append(toggle, slider);
      statusCell.appendChild(status);
      list.appendChild(row);
    }
  };
  const renderFormalizationSuppliers = () => {
    const container = $("formalizationSuppliers");
    container.replaceChildren();
    for (const supplierId of new Set(formalizationDraft.documentos.map((doc) => doc.supplierId))) {
      const supplier = suppliers.find((candidate) => candidate.id === supplierId);
      const group = document.createElement("section");
      group.className = "formalization-document-group formalization-supplier";
      group.dataset.supplierId = supplierId;
      const heading = document.createElement("h4");
      heading.textContent = supplier?.name || "Fornecedor indisponível";
      group.appendChild(heading);
      const assigned = formalizationDraft.itens.filter((entry) => entry.supplierId === supplierId && !entry.fracassado);
      const dropTarget = document.createElement("div");
      dropTarget.className = "formalization-drop-target";
      dropTarget.tabIndex = 0;
      dropTarget.setAttribute("role", "button");
      dropTarget.setAttribute("aria-label", `Vincular item a ${supplier?.name || "fornecedor indisponível"}`);
      const hint = document.createElement("p");
      hint.textContent = `${assigned.length} ite${assigned.length === 1 ? "m" : "ns"} vinculado${assigned.length === 1 ? "" : "s"}. Solte itens aqui.`;
      dropTarget.appendChild(hint);
      const list = document.createElement("ul");
      const expenseFields = [];
      assigned.forEach((entry) => {
        const item = order.itens.find((candidate) => candidate.codigo === entry.codigo);
        if (!item) return;
        const listItem = document.createElement("li");
        listItem.textContent = item.descricao;
        const values = availableDesdobros(documentType(item));
        if (values.length > 1) {
          const field = document.createElement("div");
          field.className = "field formalization-expense";
          const label = document.createElement("label");
          label.textContent = `${item.descricao} — Despesa (desdobro)`;
          const select = document.createElement("select");
          select.id = `formalization-expense-${item.codigo}`;
          label.htmlFor = select.id;
          select.setAttribute("aria-label", `Despesa de ${item.descricao}`);
          const empty = document.createElement("option");
          empty.value = "";
          empty.textContent = "Selecione a despesa";
          select.appendChild(empty);
          values.forEach((value) => {
            const option = document.createElement("option");
            option.value = String(value);
            option.textContent = String(value);
            select.appendChild(option);
          });
          select.value = values.includes(entry.desdobro) ? String(entry.desdobro) : "";
          select.addEventListener("change", () => {
            entry.desdobro = select.value ? Number(select.value) : undefined;
            renderFormalizationSuppliers();
            $(select.id).focus();
          });
          field.append(label, select);
          expenseFields.push(field);
        }
        list.appendChild(listItem);
      });
      dropTarget.appendChild(list);
      const assignItems = (entries) => {
        if (!supplier || !entries.length) return;
        entries.forEach((entry) => {
          entry.supplierId = supplierId;
          selectedFormalizationItems.delete(entry.codigo);
        });
        movingItemCodigo = null;
        renderExemptionItems();
        renderFormalizationSuppliers();
      };
      const assignItem = (codigo) => {
        const entry = formalizationDraft.itens.find((candidate) => String(candidate.codigo) === String(codigo));
        if (entry && !entry.fracassado) assignItems([entry]);
      };
      group.addEventListener("dragover", (event) => { event.preventDefault(); event.dataTransfer.dropEffect = "move"; });
      group.addEventListener("drop", (event) => {
        event.preventDefault();
        assignItem(event.dataTransfer.getData("text/plain"));
      });
      dropTarget.addEventListener("keydown", (event) => {
        if (!["Enter", " "].includes(event.key)) return;
        event.preventDefault();
        if (movingItemCodigo === null) {
          showError(new Error("Selecione primeiro um item com Enter."));
          return;
        }
        assignItem(movingItemCodigo);
      });
      group.appendChild(dropTarget);
      group.append(...expenseFields);
      for (const type of ["AF", "OS"]) {
        const values = availableDesdobros(type);
        const typed = assigned.filter((entry) => order.itens.some((item) => item.codigo === entry.codigo && documentType(item) === type));
        const oldDoc = formalizationDraft.documentos.find((entry) =>
          entry.supplierId === supplierId && entry.tipo_documento === type && entry.desdobro === undefined);
        if (values.length > 1 && typed.length && oldDoc?.numero) {
          const hint = document.createElement("p");
          hint.className = "field-hint";
          hint.textContent = `Número de ${type} do rascunho anterior: ${oldDoc.numero}. Informe-o na despesa correspondente.`;
          group.appendChild(hint);
        }
        const groups = values.length > 1 ? values.filter((value) => typed.some((entry) => entry.desdobro === value))
          : (typed.length ? [undefined] : []);
        for (const desdobro of groups) {
          let doc = formalizationDraft.documentos.find((entry) =>
            entry.supplierId === supplierId && entry.tipo_documento === type && entry.desdobro === desdobro);
          if (!doc) {
            doc = { supplierId, tipo_documento: type, numero: "", ...(desdobro === undefined ? {} : { desdobro }) };
            formalizationDraft.documentos.push(doc);
          }
          const field = document.createElement("div");
          field.className = values.length > 1 ? "field formalization-number-compact" : "field";
          const label = document.createElement("label");
          label.textContent = `Número da ${type} — ${supplier?.name || "fornecedor indisponível"}${desdobro === undefined ? "" : ` — despesa ${desdobro}`}`;
          const input = document.createElement("input");
          input.type = "text";
          input.inputMode = "numeric";
          input.maxLength = 80;
          input.value = doc.numero;
          input.setAttribute("aria-label", label.textContent);
          input.addEventListener("input", () => { doc.numero = input.value; });
          field.append(label, input);
          group.appendChild(field);
        }
      }
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-secondary btn-small";
      remove.textContent = "Remover fornecedor";
      remove.addEventListener("click", () => {
        formalizationDraft.itens.forEach((entry) => { if (entry.supplierId === supplierId) entry.supplierId = ""; });
        formalizationDraft.documentos = formalizationDraft.documentos.filter((entry) => entry.supplierId !== supplierId);
        renderExemptionItems();
        renderFormalizationSuppliers();
      });
      group.appendChild(remove);
      const actions = document.createElement("div");
      actions.className = "formalization-move-actions";
      const moveSelected = document.createElement("button");
      moveSelected.type = "button";
      moveSelected.className = "btn btn-secondary btn-small";
      moveSelected.textContent = "Mover selecionados";
      moveSelected.disabled = !supplier || !formalizationDraft.itens.some((entry) =>
        !entry.fracassado && selectedFormalizationItems.has(entry.codigo));
      moveSelected.addEventListener("click", () => assignItems(formalizationDraft.itens.filter((entry) =>
        !entry.fracassado && selectedFormalizationItems.has(entry.codigo))));
      const moveAll = document.createElement("button");
      moveAll.type = "button";
      moveAll.className = "btn btn-secondary btn-small";
      moveAll.textContent = "Mover todos os itens";
      moveAll.disabled = !supplier || !formalizationDraft.itens.some((entry) => !entry.fracassado);
      moveAll.addEventListener("click", () => assignItems(formalizationDraft.itens.filter((entry) => !entry.fracassado)));
      actions.append(moveSelected, moveAll);
      group.appendChild(actions);
      container.appendChild(group);
    }
  };
  for (const type of ["AF", "OS"]) {
    const updateDesdobros = () => {
      const values = availableDesdobros(type);
      if (values.length) {
        let changed = false;
        formalizationDraft.itens.forEach((entry) => {
          const item = order.itens.find((candidate) => candidate.codigo === entry.codigo);
          if (item && documentType(item) === type && entry.desdobro !== undefined && !values.includes(entry.desdobro)) {
            delete entry.desdobro;
            changed = true;
          }
        });
        if (values.length === 1) {
          for (const doc of formalizationDraft.documentos.filter((entry) => entry.tipo_documento === type && entry.desdobro === values[0])) {
            const single = formalizationDraft.documentos.find((entry) =>
              entry.supplierId === doc.supplierId && entry.tipo_documento === type && entry.desdobro === undefined);
            if (single) single.numero = doc.numero;
          }
        }
        formalizationDraft.documentos = formalizationDraft.documentos.filter((doc) => {
          const keep = doc.tipo_documento !== type || doc.desdobro === undefined ||
            (values.length > 1 && values.includes(doc.desdobro));
          if (!keep && !values.includes(doc.desdobro)) changed = true;
          return keep;
        });
        if (changed) $("detailsStatus").textContent = "Desdobros removidos: revise as despesas e os números da distribuição.";
      }
      renderFormalizationSuppliers();
    };
    $(`formalization${type}Desdobro`).addEventListener("change", updateDesdobros);
    $(`formalization${type}AdditionalDesdobros`).addEventListener("change", updateDesdobros);
    $(`formalization${type}AdditionalDesdobros`).addEventListener("click", updateDesdobros);
  }
  const renderSupplierResults = () => {
    const input = $("formalizationSupplier");
    const results = $("formalizationSupplierResults");
    results.replaceChildren();
    const query = window.OrderData.supplierKey(input.value);
    if (!query) return;
    const matches = suppliers.filter((supplier) => window.OrderData.supplierKey(supplier.name).includes(query)).slice(0, 20);
    if (!matches.length) {
      const empty = document.createElement("p");
      empty.className = "field-hint";
      empty.textContent = "Nenhum fornecedor encontrado.";
      results.appendChild(empty);
    }
    matches.forEach((supplier) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn btn-secondary btn-small";
      button.textContent = supplier.name;
      button.addEventListener("click", () => {
        if (!formalizationDraft.documentos.some((doc) => doc.supplierId === supplier.id)) {
          for (const type of ["AF", "OS"]) formalizationDraft.documentos.push({ supplierId: supplier.id, tipo_documento: type, numero: "" });
        }
        input.value = "";
        results.replaceChildren();
        renderExemptionItems();
        renderFormalizationSuppliers();
      });
      results.appendChild(button);
    });
  };
  $("formalizationSupplier").addEventListener("input", renderSupplierResults);
  const refreshSuppliers = async () => {
    if (!order || order.origem !== "dispensa" || !["comprador", "administrador"].includes(role) || !sessionStorage.getItem("kova_token")) return;
    const sequence = ++supplierRefreshSequence;
    try {
      const updated = await request("/api/suppliers", { auth: true });
      if (sequence !== supplierRefreshSequence || !sessionStorage.getItem("kova_token")) return;
      const changed = JSON.stringify(updated.map(({ id, name }) => [id, name])) !==
        JSON.stringify(suppliers.map(({ id, name }) => [id, name]));
      suppliers = updated;
      if (formalizationDraft.documentos.some((doc) => !suppliers.some((supplier) => supplier.id === doc.supplierId))) {
        showError(new Error("Um fornecedor da distribuição não está mais disponível. Remova-o ou selecione outro."));
      }
      renderSupplierResults();
      if (changed) {
        renderExemptionItems();
        renderFormalizationSuppliers();
      }
    } catch (error) {
      if (sequence === supplierRefreshSequence) showError(error);
    }
  };
  window.addEventListener("focus", refreshSuppliers);
  window.addEventListener("catalogimport", refreshSuppliers);
  const renderCancellations = () => {
    const list = $("cancellationsList");
    list.replaceChildren();
    const cancellations = order.cancelamentos || [];
    if (!cancellations.length) {
      const emptyList = document.createElement("ul");
      emptyList.className = "attachment-empty-list";
      const item = document.createElement("li");
      item.textContent = "Nenhuma solicitação de cancelamento.";
      emptyList.appendChild(item);
      list.appendChild(emptyList);
      return;
    }
    cancellations.forEach((cancellation) => {
      const card = document.createElement("article");
      card.className = "cancellation-card";
      const heading = document.createElement("strong");
      const identification = cancellation.number && cancellation.lot
        ? `Item ${cancellation.number}, Lote ${cancellation.lot}` : `Item do pedido ${cancellation.codigo}`;
      heading.textContent = `${identification} — ${cancellation.descricao}`;
      const summary = document.createElement("p");
      summary.textContent = `Cancelamento ${cancellation.tipo}: ${cancellation.quantidade} · ${cancellation.status}${cancellation.status === "aprovado" ? (cancellation.saldoDevolvido ? " · saldo devolvido" : " · saldo não devolvido") : ""}`;
      card.append(heading, summary);
      const files = cancellationFiles.filter((file) => file.cancellationId === cancellation.id);
      for (const file of files) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "action-btn";
        button.textContent = `Baixar ofício — ${file.filename}`;
        button.addEventListener("click", async () => {
          button.disabled = true;
          try {
            const blob = await request(`${path()}/cancellation-attachments/${encodeURIComponent(file.id)}`, { auth: true, blob: true });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = file.filename;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          } catch (error) { showError(error); }
          finally { button.disabled = false; }
        });
        card.appendChild(button);
      }
      if (role === "fornecedor") {
        const upload = document.createElement("input");
        upload.type = "file";
        upload.accept = ".pdf,application/pdf";
        upload.setAttribute("aria-label", `Ofício de cancelamento: ${cancellation.descricao}`);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "btn btn-secondary btn-small";
        button.textContent = "Anexar ofício";
        button.addEventListener("click", async () => {
          $("detailsError").textContent = "";
          if (!upload.files.length) { $("detailsError").textContent = "Selecione um ofício em PDF."; return; }
          button.disabled = true;
          try {
            const form = new FormData();
            form.append("file", upload.files[0]);
            await request(`${path()}/cancellations/${encodeURIComponent(cancellation.id)}/attachments`, { method: "POST", auth: true, body: form });
            await refresh();
            $("detailsStatus").textContent = "Ofício anexado.";
          } catch (error) { showError(error); }
          finally { button.disabled = false; }
        });
        card.append(upload, button);
      }
      if (["comprador", "administrador"].includes(role) && cancellation.status === "pendente") {
        const balance = document.createElement("select");
        balance.setAttribute("aria-label", `Devolver saldo: ${cancellation.descricao}`);
        balance.append(new Option("Devolver saldo à licitação?", ""), new Option("Sim", "sim"), new Option("Não", "nao"));
        if (!order.tenderId) {
          balance.querySelector('option[value="sim"]').disabled = true;
          balance.title = "Este pedido não está vinculado a uma licitação.";
        }
        const decide = async (decision, button) => {
          $("detailsError").textContent = "";
          if (decision === "aprovado" && !balance.value) { $("detailsError").textContent = "Informe se o saldo será devolvido à licitação."; return; }
          button.disabled = true;
          try {
            order = await request(`${path()}/cancellations/${encodeURIComponent(cancellation.id)}`, {
              method: "PATCH", auth: true, body: JSON.stringify({ versao: order.versao, decision,
                ...(decision === "aprovado" ? { releaseBalance: balance.value === "sim" } : {}) })
            });
            render();
            $("detailsStatus").textContent = `Cancelamento ${decision}.`;
          } catch (error) { showError(error); }
          finally { button.disabled = false; }
        };
        const approve = document.createElement("button");
        approve.type = "button";
        approve.className = "btn btn-primary btn-small";
        approve.textContent = "Aprovar";
        approve.addEventListener("click", () => decide("aprovado", approve));
        const reject = document.createElement("button");
        reject.type = "button";
        reject.className = "btn btn-secondary btn-small";
        reject.textContent = "Recusar";
        reject.addEventListener("click", () => decide("recusado", reject));
        card.append(balance, approve, reject);
      }
      list.appendChild(card);
    });
  };
  const loadInvoices = async () => {
    const invoices = await request(`${path()}/invoices`, { auth: true });
    const list = $("invoicesList");
    list.replaceChildren();
    if (!invoices.length) {
      const item = document.createElement("li");
      item.textContent = "Nenhuma nota fiscal anexada.";
      list.appendChild(item);
    }
    invoices.forEach((invoice) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "action-btn";
      button.textContent = `Baixar ${invoice.numero ? `nota Nº ${invoice.numero} — ` : ""}${invoice.filename}`;
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          const blob = await request(`${path()}/invoices/${encodeURIComponent(invoice.id)}`, { auth: true, blob: true });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = invoice.filename;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (error) { showError(error); }
        finally { button.disabled = false; }
      });
      item.appendChild(button);
      list.appendChild(item);
    });
  };
  const loadIssuedDocument = async () => {
    const applicable = order.origem !== "dispensa" && !order.pedidoPai && order.identificado &&
      ["AF", "OS"].includes(order.tipo_documento) && order.AF;
    $("issuedDocumentSection").classList.toggle("hidden", !applicable);
    if (!applicable) return;
    $("issuedDocumentHeading").textContent = `PDF da ${order.tipo_documento}`;
    $("issuedDocumentFileLabel").textContent = `Anexar PDF da ${order.tipo_documento} (até 5 MB)`;
    $("issuedDocumentForm").classList.add("hidden");
    $("issuedDocumentList").replaceChildren();
    const file = await request(`${path()}/issued-document`, { auth: true });
    if (file !== null && (!file || typeof file.filename !== "string" || !file.filename)) {
      throw new Error("A API retornou um documento da AF/OS inválido.");
    }
    const canManage = ["comprador", "administrador"].includes(role);
    $("issuedDocumentForm").classList.toggle("hidden", !canManage || Boolean(file));
    const list = $("issuedDocumentList");
    list.replaceChildren();
    const item = document.createElement("li");
    if (!file) {
      item.textContent = `Nenhum PDF da ${order.tipo_documento} anexado.`;
    } else {
      item.className = "issued-document-actions";
      const view = document.createElement("button");
      view.type = "button";
      view.className = "table-document-link";
      view.textContent = `🔗 ${file.filename}`;
      view.addEventListener("click", () => openPdf(view, `${path()}/issued-document/file`));
      item.appendChild(view);
      if (canManage) {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "btn btn-secondary btn-small";
        remove.textContent = "Excluir anexo";
        remove.addEventListener("click", async () => {
          if (!window.confirm(`Excluir o PDF da ${order.tipo_documento}?`)) return;
          $("detailsError").textContent = "";
          $("detailsStatus").textContent = "";
          remove.disabled = true;
          try {
            await request(`${path()}/issued-document`, { method: "DELETE", auth: true });
            try { await refresh(); }
            catch (error) { throw new Error(`PDF excluído, mas não foi possível atualizar a página: ${error.message}`); }
            $("detailsStatus").textContent = "PDF excluído.";
          } catch (error) { showError(error); }
          finally { remove.disabled = false; }
        });
        item.appendChild(remove);
      }
    }
    list.appendChild(item);
  };
  const refresh = async () => {
    const orders = await loadOrders();
    order = orders.find((candidate) => matchesOrderIdentifier(candidate, requestedId));
    if (!order) throw new Error("Pedido não encontrado ou acesso não autorizado.");
    catalogDescriptions = new Map(order.itens.filter((item) => item.catalogItemId && item.fullDescription)
      .map((item) => [item.catalogItemId, item.fullDescription]));
    const isExemption = order.origem === "dispensa";
    if (isExemption && order.itens.some((item) => !item.itemType && item.catalogItemId)) {
      const catalogItems = await request("/api/catalog-items", { auth: true });
      const itemTypes = new Map(catalogItems.map((item) => [item.id, item.itemType]));
      order.itens = order.itens.map((item) => ({
        ...item, itemType: item.itemType || itemTypes.get(item.catalogItemId)
      }));
    }
    const isGroup = Boolean(order.pedidoPai);
    const canChangeStatus = !isExemption && !isGroup && ["comprador", "administrador"].includes(role);
    configureDetailTabs(!isGroup);
    $("regularOrderItemsLayout").classList.toggle("hidden", isExemption);
    $("regularOrderItemsLayout").classList.toggle("with-status", canChangeStatus);
    $("regularOrderItemsSection").classList.toggle("hidden", order.status === "em aberto" &&
      (role === "fornecedor" || (role === "solicitador" && order.identificado &&
        ["AF", "OS"].includes(order.tipo_documento) && !isGroup)));
    $("exemptionSection").classList.toggle("hidden", !isExemption);
    $("statusSection").classList.toggle("hidden", isExemption || isGroup || !["comprador", "administrador"].includes(role));
    $("cancellationSection").classList.toggle("hidden", isExemption || isGroup);
    $("invoicesSection").classList.toggle("hidden", isExemption || isGroup);
    $("exemptionDocumentsSection").classList.toggle("hidden", !isExemption);
    if (isExemption) {
      exemptionFiles = await request(`/api/exemptions/${encodeURIComponent(order.id)}/documents`, { auth: true });
      if (["comprador", "administrador"].includes(role)) {
        const sequence = ++supplierRefreshSequence;
        const updated = await request("/api/suppliers", { auth: true });
        if (sequence === supplierRefreshSequence) suppliers = updated;
      }
      const saved = order.formalizacaoRascunho || {};
      formalizationDraft = {
        itens: order.itens.filter((item) => !item.formalizacaoId && !item.fracassado).map((item) => {
          const entry = saved.itens?.find((candidate) => candidate.codigo === item.codigo);
          return entry ? { ...entry } : { codigo: item.codigo, supplierId: "", preco: item.valor_unitario, fracassado: false };
        }),
        documentos: (saved.documentos || []).map((entry) => ({ ...entry }))
      };
      desdobroFields.set(saved.desdobrosAF || []);
      formalizationDesdobrosOS.set(saved.desdobrosOS || []);
    } else if (!isGroup) cancellationFiles = await request(`${path()}/cancellation-attachments`, { auth: true });
    render();
    if (!isExemption && !isGroup) await loadInvoices();
    $("detailsContent").classList.remove("hidden");
    await supplierShare.load(order);
    await loadIssuedDocument();
  };
  const submit = (formId, handler, errorId = "detailsError", statusId = "detailsStatus") => {
    $(formId).addEventListener("submit", async (event) => {
      event.preventDefault();
      const formalizing = formId === "formalizationForm";
      if (formalizing && formalizationBusy) return;
      if (formalizing) {
        formalizationBusy = true;
        $("exemptionSection").inert = true;
      }
      const button = event.currentTarget.querySelector('button[type="submit"]');
      button.disabled = true;
      $(errorId).textContent = "";
      $(statusId).textContent = "";
      try { await handler(); } catch (error) { $(errorId).textContent = error.message; }
      finally {
        button.disabled = false;
        if (formalizing) {
          formalizationBusy = false;
          $("exemptionSection").inert = false;
        }
      }
    });
  };
  $("deleteApprovedExemption").addEventListener("click", async () => {
    if (!order || order.origem !== "dispensa" || order.status !== "aprovado" ||
        !["comprador", "administrador"].includes(role) || $("deleteApprovedExemption").disabled) return;
    if (!window.confirm(`Excluir ${displayOrderLabel(order)} permanentemente? As AF/OS geradas e os documentos da dispensa também serão excluídos. A exclusão não é permitida se houver entregas, notas fiscais ou histórico de cancelamento.`)) return;
    $("detailsError").textContent = "";
    $("deleteApprovedExemption").disabled = true;
    try {
      await request(`/api/exemptions/${encodeURIComponent(order.id)}`, {
        method: "DELETE", auth: true, body: JSON.stringify({ versao: order.versao })
      });
      window.alert("Dispensa e AF/OS vinculadas excluídas com sucesso.");
      location.href = "pedidos.html";
    } catch (error) {
      showError(error);
      $("deleteApprovedExemption").disabled = false;
    }
  });
  $("exemptionTitleForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("detailsError").textContent = "";
    $("detailsStatus").textContent = "";
    const button = $("saveExemptionTitle");
    button.disabled = true;
    try {
      order = await request(`/api/exemptions/${encodeURIComponent(order.id)}/title`, {
        method: "PATCH", auth: true, body: JSON.stringify({ versao: order.versao, titulo: $("exemptionTitle").value.trim() })
      });
      render();
      $("detailsStatus").textContent = "Título da contratação atualizado.";
    } catch (error) {
      showError(error);
    } finally {
      button.disabled = false;
    }
  });
  $("orderStatus").addEventListener("change", updateStatusFields);
  const decideExemption = async (decision) => {
    $("detailsError").textContent = "";
    $("approveExemption").disabled = true;
    $("rejectExemption").disabled = true;
    try {
      await request(`/api/exemptions/${encodeURIComponent(order.id)}/decision`, { method: "PATCH", auth: true,
        body: JSON.stringify({ versao: order.versao, decision }) });
      await refresh();
      $("detailsStatus").textContent = "Decisão registrada.";
    } catch (error) { showError(error); }
    finally { $("approveExemption").disabled = false; $("rejectExemption").disabled = false; }
  };
  $("approveExemption").addEventListener("click", () => decideExemption("aprovado"));
  $("rejectExemption").addEventListener("click", () => decideExemption("indeferido"));
  const draftDesdobros = (type) => {
    const primary = $(`formalization${type}Desdobro`);
    const additional = $(`formalization${type}AdditionalDesdobros`);
    if (primary.disabled || (!primary.value.trim() && ![...additional.querySelectorAll("input")].some((input) => input.value.trim()))) return undefined;
    return type === "AF" ? desdobroFields.read() : formalizationDesdobrosOS.read();
  };
  $("saveFormalizationDraft").addEventListener("click", async () => {
    if (formalizationBusy) return;
    formalizationBusy = true;
    $("exemptionSection").inert = true;
    const button = $("saveFormalizationDraft");
    button.disabled = true;
    $("detailsError").textContent = "";
    $("detailsStatus").textContent = "";
    try {
      if (formalizationDraft.itens.some((entry) => entry.preco === null || !Number.isFinite(entry.preco) ||
        entry.preco < 0 || entry.preco > 1e9 || Math.abs(entry.preco * 100 - Math.round(entry.preco * 100)) > 1e-6)) {
        throw new Error("Informe um preço final válido para cada item antes de salvar o rascunho.");
      }
      const rascunho = { ...formalizationDraft };
      for (const type of ["AF", "OS"]) {
        const values = draftDesdobros(type);
        if (values) rascunho[`desdobros${type}`] = values;
      }
      const saved = await request(`/api/exemptions/${encodeURIComponent(order.id)}/formalization-draft`, {
        method: "PATCH", auth: true, body: JSON.stringify({ versao: order.versao, rascunho })
      });
      if (!Number.isSafeInteger(saved.versao)) throw new Error("O rascunho foi enviado, mas a API não retornou a versão atual. Recarregue a página.");
      order.versao = saved.versao;
      order.formalizacaoRascunho = saved.formalizacaoRascunho;
      $("detailsStatus").textContent = "Rascunho da distribuição salvo.";
    } catch (error) { showError(error); }
    finally {
      button.disabled = false;
      formalizationBusy = false;
      $("exemptionSection").inert = false;
    }
  });
  submit("formalizationForm", async () => {
    const selected = formalizationDraft.itens;
    if (selected.some((entry) => !entry.fracassado && !entry.supplierId)) {
      throw new Error("Distribua todos os itens ou marque-os como fracassados.");
    }
    if (selected.some((entry) => !entry.fracassado && (entry.preco === null || !Number.isFinite(entry.preco) ||
      entry.preco < 0 || entry.preco > 1e9 || Math.abs(entry.preco * 100 - Math.round(entry.preco * 100)) > 1e-6))) {
      throw new Error("Informe um preço final válido para cada item.");
    }
    if (selected.some((entry) => !entry.fracassado && !suppliers.some((supplier) => supplier.id === entry.supplierId))) {
      throw new Error("Um fornecedor da distribuição não está mais disponível.");
    }
    if (selected.some((entry) => {
      const item = order.itens.find((candidate) => candidate.codigo === entry.codigo);
      return !item || (!entry.fracassado && !["material", "patrimonio", "servico"].includes(item.itemType));
    })) throw new Error("Não foi possível identificar o tipo de um item da dispensa.");
    if (selected.some((entry) => {
      if (entry.fracassado) return false;
      const item = order.itens.find((candidate) => candidate.codigo === entry.codigo);
      const values = availableDesdobros(documentType(item));
      return values.length > 1 && !values.includes(entry.desdobro);
    })) throw new Error("Selecione a despesa de cada item distribuído.");
    if (selected.some((entry) => !entry.fracassado && !formalizationDraft.documentos.some((doc) =>
      doc.supplierId === entry.supplierId &&
      order.itens.some((item) => item.codigo === entry.codigo && documentType(item) === doc.tipo_documento &&
        doc.desdobro === (availableDesdobros(doc.tipo_documento).length > 1 ? entry.desdobro : undefined))))) {
      throw new Error("A distribuição do fornecedor está incompleta. Remova e adicione o fornecedor novamente.");
    }
    const afDesdobros = configuredDesdobros("AF");
    const osDesdobros = configuredDesdobros("OS");
    const formalizacoes = [];
    for (const doc of formalizationDraft.documentos) {
      const { supplierId, tipo_documento: type } = doc;
      const values = availableDesdobros(type);
      const itens = selected.filter((entry) => !entry.fracassado && entry.supplierId === supplierId &&
        order.itens.some((item) => item.codigo === entry.codigo && documentType(item) === type) &&
        doc.desdobro === (values.length > 1 ? entry.desdobro : undefined))
        .map(({ codigo, preco }) => ({ codigo, preco }));
      if (!itens.length) continue;
      const number = doc.numero.trim();
      if (!/^\d{1,80}$/.test(number)) throw new Error(`Informe o número da ${type} usando apenas dígitos.`);
      const hasDesdobros = type === "AF" ? afDesdobros?.length : osDesdobros?.length;
      const group = { supplierId, numero: number, itens };
      if (doc.desdobro !== undefined) group.desdobro = doc.desdobro;
      if (!hasDesdobros) group.desdobros = type === "AF" ? desdobroFields.read() : formalizationDesdobrosOS.read();
      formalizacoes.push(group);
    }
    const result = await request(`/api/exemptions/${encodeURIComponent(order.id)}/formalizations`, {
      method: "POST", auth: true, body: JSON.stringify({
        versao: order.versao, encerrar: true, formalizacoes,
        fracassados: selected.filter((entry) => entry.fracassado).map((entry) => entry.codigo)
      })
    });
    try { await refresh(); }
    catch (error) {
      $("formalizationForm").classList.add("hidden");
      throw new Error(`Dispensa encerrada, mas não foi possível atualizar a página: ${error.message}. Recarregue a página.`);
    }
    $("detailsStatus").textContent = result.children.length
      ? `${result.children.map((child) => `${child.tipo_documento} ${child.AF}`).join(", ")} gerada(s) e enviada(s) ao(s) fornecedor(es).`
      : "Dispensa encerrada com todos os itens fracassados.";
  });
  submit("statusForm", async () => {
    const status = $("orderStatus").value;
    const cancellationDate = status === "cancelado" ? $("cancellationDate").value : "";
    if (status === order.status && (status !== "cancelado" || cancellationDate === order.cancelledAt)) {
      throw new Error("Selecione um status diferente.");
    }
    const document = status === "em aberto"
      ? { tipo_documento: $("statusDocumentType").value, AF: $("statusDocumentNumber").value.trim() }
      : status === "cancelado" ? { cancelledAt: cancellationDate } : {};
    order = await setStatus(order, status, document);
    render();
    $("detailsStatus").textContent = "Status atualizado.";
    try { await loadIssuedDocument(); }
    catch (error) { throw new Error(`Status atualizado, mas não foi possível atualizar os anexos: ${error.message}`); }
    await supplierShare.load(order);
  });
  submit("deadlineForm", async () => {
    order = await request(`${path()}/deadline`, { method: "PATCH", auth: true, body: JSON.stringify({ data_entrega: $("deadline").value, versao: order.versao }) });
    render();
    $("detailsStatus").textContent = "Prazo atualizado.";
  });
  submit("deliveryForm", async () => {
    const itens = [...$("deliveryItems").querySelectorAll("input[data-codigo]")].map((input) => ({
      codigo: Number(input.dataset.codigo), quantidade_entregue: Number(input.value)
    }));
    order = await request(`${path()}/delivery`, { method: "PATCH", auth: true, body: JSON.stringify({ itens, versao: order.versao }) });
    render();
    $("detailsStatus").textContent = "Quantidades entregues atualizadas.";
  });
  submit("commentForm", async () => {
    await request(`${path()}/comments`, { method: "POST", auth: true, body: JSON.stringify({ texto: $("message").value }) });
    $("message").value = "";
    await refresh();
    $("commentStatus").textContent = "Mensagem enviada.";
  }, "commentError", "commentStatus");
  submit("invoiceForm", async () => {
    const form = new FormData();
    form.append("numero", $("invoiceNumber").value.trim());
    form.append("file", $("invoice").files[0]);
    await request(`${path()}/invoices`, { method: "POST", auth: true, body: form });
    $("invoice").value = "";
    $("invoiceNumber").value = "";
    $("detailsStatus").textContent = "Nota fiscal enviada.";
    try { await refresh(); }
    catch (error) { throw new Error(`Nota fiscal enviada, mas não foi possível atualizar a página: ${error.message}`); }
  });
  submit("issuedDocumentForm", async () => {
    if (!["comprador", "administrador"].includes(role)) throw new Error("Seu perfil não pode anexar o PDF.");
    const form = new FormData();
    form.append("file", $("issuedDocumentFile").files[0]);
    await request(`${path()}/issued-document`, { method: "POST", auth: true, body: form });
    $("issuedDocumentFile").value = "";
    try { await refresh(); }
    catch (error) { throw new Error(`PDF enviado, mas não foi possível atualizar a página: ${error.message}`); }
    $("detailsStatus").textContent = "PDF anexado.";
  });
  if (!sessionStorage.getItem("kova_token")) {
    showError(new Error("Entre na sua conta para acessar os detalhes do pedido."));
  } else {
    if (["comprador", "administrador"].includes(role)) $("statusSection").classList.remove("hidden");
    if (role === "fornecedor") {
      $("deadlineSection").classList.remove("hidden");
      $("invoiceForm").classList.remove("hidden");
    }
    refresh().catch(showError);
  }
})();
