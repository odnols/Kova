(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { loadOrders, request, setStatus, orderLabel, orderIdentifier, matchesOrderIdentifier, shortItemDescription, formatDate, bindDescriptionTooltip } = window.OrderData;
  const requestedId = new URLSearchParams(location.search).get("id");
  const role = sessionStorage.getItem("kova_role");
  let order;
  let cancellationFiles = [];
  let exemptionFiles = [];
  let suppliers = [];
  let supplierRefreshSequence = 0;
  let following = false;
  let followSequence = 0;
  let deliveryMapKey = "";
  let catalogDescriptions = new Map();
  const hideDeliveryDescription = bindDescriptionTooltip($("deliveryItems"), $("deliveryItemDescription"));
  const desdobroFields = window.OrderData.bindDesdobroFields(
    $("formalizationDesdobro"), $("formalizationAdditionalDesdobros"), $("formalizationAddDesdobro"));
  const path = () => `/api/orders/${encodeURIComponent(order.id)}`;
  const showError = (error) => { $("detailsError").textContent = error.message; };
  const setFollowing = (value) => {
    following = value;
    $("followOrder").textContent = value ? "Deixar de acompanhar" : "Acompanhar pedido";
    $("followOrder").setAttribute("aria-pressed", String(value));
    $("followOrder").disabled = false;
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
    $("statusDocumentFields").classList.toggle("hidden", !needed);
    $("statusDocumentType").required = needed;
    $("statusDocumentNumber").required = needed;
  };
  const render = () => {
    hideDeliveryDescription();
    const editable = ["comprador", "administrador"].includes(role) && order.identificado &&
      order.origem !== "dispensa" && !order.dispensaId && !order.pedidoPai;
    $("editOrderLink").classList.toggle("hidden", !editable);
    if (editable) $("editOrderLink").href = `criar.html?id=${encodeURIComponent(order.id)}`;
    if (Object.hasOwn(order, "deliveryLocation")) {
      const mapKey = JSON.stringify(order.deliveryLocation);
      if (deliveryMapKey !== mapKey) {
        deliveryMapKey = mapKey;
        window.DeliveryMap.render($("deliveryMap"), order.deliveryLocation);
      }
    }
    $("orderTitle").textContent = (() => {
      if (order.identificado && order.tipo_documento && order.AF) {
        const year = order.data.slice(2, 4);
        const number = order.AF.replace(/^0+(?=\d)/, "");
        return `${year} ${order.tipo_documento} ${number}`;
      }
      return orderLabel(order);
    })();
    
    if (order.codigo_compartilhamento) {
      const codeElement = document.createElement("span");
      codeElement.className = "share-code";
      codeElement.textContent = `🔗 ${order.codigo_compartilhamento}`;
      $("orderTitle").parentElement.insertBefore(codeElement, $("orderTitle").nextSibling);
    }
    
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
    const isOnTime = hasDeadline && order.data_entrega >= localDate();
    
    const descriptionParts = [order.descricao, order.origem === "dispensa" ? "Dispensa de licitação" : order.fornecedor, deadline];
    $("orderDescription").replaceChildren();
    descriptionParts.forEach((value, index) => {
      if (index) {
        const separator = document.createElement("span");
        separator.textContent = " · ";
        $("orderDescription").appendChild(separator);
      }
      const part = document.createElement("span");
      part.textContent = value || "";
      if (index === 2) part.className = `deadline-pill${isOverdue ? " overdue" : isOnTime ? " on-time" : ""}`;
      $("orderDescription").appendChild(part);
    });
    $("orderDepartment").textContent = order.departmentName ? `Departamento: ${order.departmentName}` : "";
    $("orderDepartment").hidden = !order.departmentName;
    $("orderDesdobros").textContent = order.desdobros?.length
      ? `Desdobro${order.desdobros.length > 1 ? "s" : ""}: ${order.desdobros.join(", ")}`
      : "Desdobro: não informado";
    $("deadline").value = order.data_entrega;
    $("orderStatus").value = order.status;
    $("orderStatus").querySelector('option[value="concluido"]').disabled = ["pendente", "indeferido"].includes(order.status);
    $("orderStatus").querySelector('option[value="indeferido"]').disabled = !["pendente", "em aberto", "indeferido"].includes(order.status);
    $("statusDocumentType").value = order.tipo_documento;
    $("statusDocumentNumber").value = order.AF;
    updateStatusFields();
    if (role === "fornecedor") {
      $("deliverySection").classList.toggle("hidden", order.status !== "em aberto");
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
        if (remaining > 1e-9 && !pending) {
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
        } else {
          cancel.textContent = pending ? "Solicitação pendente" : "Sem quantidade disponível";
        }
        row.append(valueCell(item.lot ?? item.lote), valueCell(item.number ?? item.numero), description, total, quantity, cancel);
        items.appendChild(row);
      });
    }
    renderCancellations();
    if (order.origem === "dispensa") renderExemption();
    $("publicLinkSection").classList.toggle("hidden", !order.codigo_publico);
    if (order.codigo_publico) {
      const link = new URL("pedidos.html", location.href);
      link.searchParams.set("code", order.codigo_publico);
      $("publicOrderLink").href = link.href;
      $("publicOrderLink").textContent = link.href;
    }
    const list = $("detailComments");
    window.CommentUI.render(list, order.comentarios, "Nenhuma mensagem registrada.");
    refreshFollowing().catch(showError);
  };
  const renderExemption = () => {
    const buyer = ["comprador", "administrador"].includes(role);
    $("exemptionStatus").textContent = `Situação: ${order.status}`;
    $("exemptionDecision").classList.toggle("hidden", !buyer || order.status !== "pendente");
    $("formalizationForm").classList.toggle("hidden", !buyer || order.status !== "aprovado");
    const needsDesdobros = !order.desdobros?.length;
    $("formalizationDesdobroField").hidden = !needsDesdobros;
    desdobroFields.setEnabled(needsDesdobros);
    const files = $("exemptionFiles");
    files.replaceChildren();
    const labels = { termo: "Termo de referência", reserva: "Reserva orçamentária", demanda: "Formalização de demanda" };
    for (const file of exemptionFiles) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "action-btn";
      button.textContent = `${labels[file.type]} — ${file.filename}`;
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          const blob = await request(`/api/exemptions/${encodeURIComponent(order.id)}/documents/${encodeURIComponent(file.type)}`, { auth: true, blob: true });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = file.filename;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (error) { showError(error); }
        finally { button.disabled = false; }
      });
      files.appendChild(button);
    }
    const list = $("exemptionItems");
    list.replaceChildren();
    for (const item of order.itens) {
      const row = document.createElement("div");
      row.className = "cancellation-card";
      const title = document.createElement("p");
      title.textContent = `${item.descricao} · ${item.quantidade} ${item.unidade || ""} · preço estimado: ${window.OrderData.money(item.valor_unitario)}${item.formalizacaoId ? ` · fornecedor: ${item.supplierName} · preço final: ${window.OrderData.money(item.finalPrice)} · AF/OS: ${item.formalizacaoId}` : ""}`;
      row.appendChild(title);
      if (item.formalizacaoId) {
        const link = document.createElement("a");
        link.href = `pedido.html?id=${encodeURIComponent(item.formalizacaoIdentificador || item.formalizacaoId)}`;
        link.textContent = "Ver AF/OS";
        row.appendChild(link);
      }
      if (buyer && order.status === "aprovado" && !item.formalizacaoId) {
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.value = String(item.codigo);
        checkbox.setAttribute("aria-label", `Selecionar ${item.descricao}`);
        const price = document.createElement("input");
        price.type = "number";
        price.min = "0";
        price.step = "0.01";
        price.value = String(item.valor_unitario);
        window.OrderData.bindUnitPriceInput(price);
        price.setAttribute("aria-label", `Preço final de ${item.descricao}`);
        row.append(checkbox, price);
      }
      list.appendChild(row);
    }
    $("formalizationSupplier").value = "";
    $("formalizationSupplier").dataset.id = "";
    $("formalizationSupplierResults").replaceChildren();
  };
  const renderSupplierResults = () => {
    const input = $("formalizationSupplier");
    const results = $("formalizationSupplierResults");
    results.replaceChildren();
    const query = window.OrderData.supplierKey(input.value);
    if (!query || input.dataset.id) return;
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
        input.value = supplier.name;
        input.dataset.id = supplier.id;
        results.replaceChildren();
      });
      results.appendChild(button);
    });
  };
  $("formalizationSupplier").addEventListener("input", () => {
    $("formalizationSupplier").dataset.id = "";
    renderSupplierResults();
  });
  const refreshSuppliers = async () => {
    if (!order || order.origem !== "dispensa" || !["comprador", "administrador"].includes(role) || !sessionStorage.getItem("kova_token")) return;
    const sequence = ++supplierRefreshSequence;
    try {
      const updated = await request("/api/suppliers", { auth: true });
      if (sequence !== supplierRefreshSequence || !sessionStorage.getItem("kova_token")) return;
      suppliers = updated;
      const input = $("formalizationSupplier");
      if (input.dataset.id) {
        const selected = suppliers.find((supplier) => supplier.id === input.dataset.id);
        if (selected) input.value = selected.name;
        else {
          input.dataset.id = "";
          showError(new Error("O fornecedor selecionado não está mais disponível. Pesquise e selecione outro fornecedor."));
        }
      }
      renderSupplierResults();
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
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "Nenhuma solicitação de cancelamento.";
      list.appendChild(empty);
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
  const refresh = async () => {
    const orders = await loadOrders();
    order = orders.find((candidate) => matchesOrderIdentifier(candidate, requestedId));
    if (!order) throw new Error("Pedido não encontrado ou acesso não autorizado.");
    catalogDescriptions = new Map(order.itens.filter((item) => item.catalogItemId && item.fullDescription)
      .map((item) => [item.catalogItemId, item.fullDescription]));
    const isExemption = order.origem === "dispensa";
    const isGroup = Boolean(order.pedidoPai);
    $("exemptionSection").classList.toggle("hidden", !isExemption);
    $("statusSection").classList.toggle("hidden", isExemption || isGroup || !["comprador", "administrador"].includes(role));
    $("cancellationSection").classList.toggle("hidden", isExemption || isGroup);
    $("invoicesSection").classList.toggle("hidden", isExemption || isGroup);
    if (isExemption) {
      exemptionFiles = await request(`/api/exemptions/${encodeURIComponent(order.id)}/documents`, { auth: true });
      if (["comprador", "administrador"].includes(role)) {
        const sequence = ++supplierRefreshSequence;
        const updated = await request("/api/suppliers", { auth: true });
        if (sequence === supplierRefreshSequence) suppliers = updated;
      }
    } else if (!isGroup) cancellationFiles = await request(`${path()}/cancellation-attachments`, { auth: true });
    render();
    if (!isExemption && !isGroup) await loadInvoices();
    $("detailsContent").classList.remove("hidden");
  };
  const submit = (formId, handler, errorId = "detailsError", statusId = "detailsStatus") => {
    $(formId).addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = event.currentTarget.querySelector('button[type="submit"]');
      button.disabled = true;
      $(errorId).textContent = "";
      $(statusId).textContent = "";
      try { await handler(); } catch (error) { $(errorId).textContent = error.message; }
      finally { button.disabled = false; }
    });
  };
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
  submit("formalizationForm", async () => {
    const itens = [...$("exemptionItems").querySelectorAll('input[type="checkbox"]:checked')].map((checkbox) => {
      const input = checkbox.parentElement.querySelector('input[type="number"]');
      if (!input.value || !input.validity.valid) throw new Error("Informe um preço final válido para cada item selecionado.");
      return { codigo: Number(checkbox.value), preco: Number(input.value) };
    });
    if (!itens.length) throw new Error("Selecione pelo menos um item.");
    const supplierId = $("formalizationSupplier").dataset.id;
    if (!supplierId || !suppliers.some((supplier) => supplier.id === supplierId)) {
      throw new Error("Pesquise e selecione um fornecedor cadastrado.");
    }
    const child = await request(`/api/exemptions/${encodeURIComponent(order.id)}/formalizations`, {
      method: "POST", auth: true, body: JSON.stringify({ versao: order.versao, supplierId,
        tipo_documento: $("formalizationType").value, AF: $("formalizationNumber").value.trim(), itens,
        ...(!order.desdobros?.length ? { desdobros: desdobroFields.read() } : {}) })
    });
    await refresh();
    $("detailsStatus").textContent = `AF/OS gerada no pedido ${child.id} e enviada ao fornecedor.`;
  });
  submit("statusForm", async () => {
    const status = $("orderStatus").value;
    if (status === order.status) throw new Error("Selecione um status diferente.");
    const document = status === "em aberto"
      ? { tipo_documento: $("statusDocumentType").value, AF: $("statusDocumentNumber").value.trim() }
      : {};
    order = await setStatus(order, status, document);
    render();
    $("detailsStatus").textContent = "Status atualizado.";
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
