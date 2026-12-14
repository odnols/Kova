(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { money, shortItemDescription, estimateDeadline, loadOrders, saveOrder, request, supplierCodeFromDocument, normalizeTaxDocument, formatTaxDocument } = window.OrderData;
  let orders = [];
  const editingId = new URLSearchParams(location.search).get("id");
  const initialTenderId = new URLSearchParams(location.search).get("tender");
  let supplierDocumentSequence = 0;
  let currentSupplierCode = "";
  let editingSupplier = null;
  let pickupPreviewSequence = 0;
  let newComments = [];
  let currentUser;
  let linkedOrder = true;
  let availableItems = [];
  let availabilitySequence = 0;
  let editingOrder = null;
  let deliveryLocations = [];
  let knownDepartments = [];
  let automaticLocation = "";
  let knownTenders = [];
  let exemption = false;
  let catalogReady = false;
  let catalogRefreshSequence = 0;
  let requestedItemTooltip;
  let activeItemInfo;

  const localDate = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  const supplierShare = window.OrderData.bindSupplierShare({
    button: $("supplierShareLink"), status: $("supplierShareStatus"), fallback: $("supplierShareFallback"),
    input: $("supplierShareUrl"), request, onError: (error) => { $("supplierShareStatus").textContent = error.message; }
  });
  const itemDescription = (row) => {
    const input = row.querySelector(".item-description");
    return input.dataset.fullDescription ?? input.value;
  };
  const desdobroFields = window.OrderData.bindDesdobroFields($("desdobro"), $("additionalDesdobros"), $("addDesdobro"));
  const exemptionDesdobrosAF = window.OrderData.bindDesdobroFields(
    $("exemptionDesdobroAF"), $("exemptionAdditionalDesdobrosAF"), $("exemptionAddDesdobroAF"));
  const exemptionDesdobrosOS = window.OrderData.bindDesdobroFields(
    $("exemptionDesdobroOS"), $("exemptionAdditionalDesdobrosOS"), $("exemptionAddDesdobroOS"));
  const isNewCatalogOrder = () => !editingOrder && (linkedOrder || exemption);
  const isBulkTenderOrder = () => !editingOrder && linkedOrder;
  const isIssuedDocument = () => Boolean(editingOrder?.identificado && ["AF", "OS"].includes(editingOrder.tipo_documento));
  const getRequestedItemTooltip = () => {
    if (requestedItemTooltip) return requestedItemTooltip;
    requestedItemTooltip = document.createElement("div");
    requestedItemTooltip.id = "requested-item-tooltip";
    requestedItemTooltip.className = "requested-item-detail";
    requestedItemTooltip.setAttribute("role", "tooltip");
    requestedItemTooltip.hidden = true;
    document.body.appendChild(requestedItemTooltip);
    return requestedItemTooltip;
  };
  const bindItemTooltip = (info, fullDescription, unit) => {
    info.setAttribute("aria-controls", "requested-item-tooltip");
    const detail = getRequestedItemTooltip();
    const placeDetail = (x, y) => {
      window.OrderData.positionDescriptionTooltip(detail, x, y);
    };
    const showDetail = (x, y) => {
      if (activeItemInfo && activeItemInfo !== info) activeItemInfo.setAttribute("aria-expanded", "false");
      activeItemInfo = info;
      window.OrderData.renderItemDescription(detail, typeof fullDescription === "function" ? fullDescription() : fullDescription, unit);
      detail.hidden = false;
      info.setAttribute("aria-expanded", "true");
      placeDetail(x, y);
    };
    const hideDetail = () => {
      if (activeItemInfo !== info) return;
      detail.hidden = true;
      info.setAttribute("aria-expanded", "false");
      activeItemInfo = null;
    };
    const followPointer = (event) => showDetail(event.clientX, event.clientY);
    info.addEventListener("pointerenter", followPointer);
    info.addEventListener("pointermove", (event) => placeDetail(event.clientX, event.clientY));
    info.addEventListener("pointerleave", hideDetail);
    info.addEventListener("wheel", (event) => window.OrderData.scrollDescriptionTooltip(detail, event), { passive: false });
    info.addEventListener("focus", () => {
      const bounds = info.getBoundingClientRect();
      showDetail(bounds.left, bounds.bottom);
    });
    info.addEventListener("blur", hideDetail);
  };
  const addCatalogItemRow = (item) => {
    const tender = isBulkTenderOrder();
    const itemId = item.tenderItemId || item.catalogItemId || "";
    const candidate = availableItems.find((entry) => entry.id === itemId);
    const summary = tender ? candidate?.description : candidate?.name;
    const description = String(summary || item.descricao || "");
    const fullDescription = String((tender ? candidate?.fullDescription : candidate?.description) || item.fullDescription || description);
    const unit = String(candidate?.unit || item.unidade || "");
    const quantity = item.quantidade ?? (tender ? "" : 1);
    const price = item.valor_unitario ?? candidate?.price ?? 0;
    const balance = Number(candidate?.available) || 0;
    const row = document.createElement("tr");
    row.dataset.canceled = "0";
    row.innerHTML = `
      <td class="requested-index-cell" data-label="Lote"><input class="item-lot" aria-label="Lote" maxlength="80" value="${escapeHtml(candidate?.lot ?? item.lote ?? "")}" ${tender ? "disabled" : ""}></td>
      <td class="requested-index-cell" data-label="Item"><input class="item-number" aria-label="Item" maxlength="80" value="${escapeHtml(candidate?.number ?? item.numero ?? "")}" ${tender ? "disabled" : ""}></td>
      <td class="requested-description-cell" data-label="Descrição resumida">
        <div class="requested-item-summary">${tender
          ? `<span>${escapeHtml(shortItemDescription(description))}</span>`
          : `<input type="text" class="requested-description-display" aria-label="Descrição resumida" value="${escapeHtml(shortItemDescription(description, 30))}" readonly>`}<button type="button" class="item-info" aria-label="Descrição completa de ${escapeHtml(description)}" aria-expanded="false" aria-controls="requested-item-tooltip">i</button></div>
        <input type="hidden" class="item-description" value="${escapeHtml(description)}">
        <input type="hidden" class="item-brand" value="${escapeHtml(candidate?.brand || "")}" readonly>
      </td>
      ${tender ? `<td class="requested-item-balance" data-label="Saldo atual"><input class="requested-balance" type="text" aria-label="Saldo atual" value="${escapeHtml(balance)}" disabled></td>` : ""}
      <td class="requested-quantity-cell" data-label="Qtd. pedido"><input class="item-quantity" aria-label="Quantidade a pedir" type="number" min="${tender ? 0 : 1}" step="1" inputmode="numeric" ${tender ? `max="${escapeHtml(balance)}"` : "required"} value="${escapeHtml(quantity)}"></td>
      <td class="requested-price-cell" data-label="Preço unitário"><span class="requested-price-field${tender ? " requested-field-locked" : ""}"><span class="requested-price-prefix" aria-hidden="true">R$</span><input class="item-price" aria-label="Preço unitário" type="number" min="0" step="0.01" value="${escapeHtml(price)}" ${tender ? "disabled" : "required"}></span></td>
      <td class="line-total requested-total-cell" data-label="Preço total">${money(Number(quantity || 0) * Number(price || 0))}</td>
      <td class="requested-item-reset" data-label="Redefinir"><input type="hidden" class="item-delivered" value="0"><input type="hidden" class="item-catalog" value="${escapeHtml(itemId)}"><span class="line-delivered" hidden></span><span class="line-open" hidden></span><button type="button" class="remove-item" aria-label="${tender ? "Limpar quantidade" : "Remover item"}" title="${tender ? "Limpar quantidade" : "Remover item"}">×</button></td>`;
    $("itemsBody").appendChild(row);
    window.OrderData.bindUnitPriceInput(row.querySelector(".item-price"));
    row.querySelectorAll("input").forEach((input) => input.addEventListener("input", updateTotal));
    bindItemTooltip(row.querySelector(".item-info"), fullDescription, unit);
    const quantityInput = row.querySelector(".item-quantity");
    if (tender) {
      quantityInput.addEventListener("keydown", (event) => {
        if ([".", ",", "e", "E", "+", "-"].includes(event.key)) event.preventDefault();
      });
      quantityInput.addEventListener("input", () => {
        if (quantityInput.value && !Number.isInteger(Number(quantityInput.value))) {
          quantityInput.value = "";
          $("formError").textContent = "Informe a quantidade em números inteiros.";
        } else if ($("formError").textContent === "Informe a quantidade em números inteiros.") {
          $("formError").textContent = "";
        }
        updateTotal();
      });
    }
    row.querySelector(".remove-item").addEventListener("click", () => {
      $("formError").textContent = "";
      if (tender) {
        quantityInput.value = "";
      } else {
        row.remove();
        renderItemSearch();
      }
      updateTotal();
    });
    updateTotal();
  };
  const addItemRow = (item = { descricao: "", quantidade: 1, quantidade_entregue: 0, valor_unitario: 0 }) => {
    if (isNewCatalogOrder()) {
      addCatalogItemRow(item);
      return;
    }
    const itemId = item.tenderItemId || item.catalogItemId || "";
    const candidate = availableItems.find((entry) => entry.id === itemId);
    const lot = candidate?.lot ?? item.lote ?? item.lot ?? "—";
    const number = candidate?.number ?? item.numero ?? item.number ?? "—";
    const itemLocked = Boolean(editingOrder?.cancelamentos?.some((entry) => ["pendente", "aprovado"].includes(entry.status)));
    const registeredItem = isIssuedDocument() && editingOrder.itens.includes(item);
    const quantity = Number(item.quantidade) || 1;
    const deliveredQuantity = Number(item.quantidade_entregue) || 0;
    const price = Number(item.valor_unitario) || 0;
    const row = document.createElement("tr");
    row.dataset.canceled = String(item.quantidade_cancelada || 0);
    row.innerHTML = `${editingOrder ? `<td class="requested-index-cell" data-label="Lote"><input class="item-lot" aria-label="Lote" value="${escapeHtml(lot)}" disabled></td>
      <td class="requested-index-cell" data-label="Item"><input class="item-number" aria-label="Item" value="${escapeHtml(number)}" disabled></td>` : ""}<td class="edit-description-cell" data-label="Descrição do item"><div class="edit-item-description"><input class="item-description" aria-label="Descrição do item" placeholder="Descrição do item" maxlength="200" value="${escapeHtml(item.descricao || "")}" required>${editingOrder ? `<button type="button" class="item-info" aria-label="Descrição completa de ${escapeHtml(item.descricao || "item")}" aria-expanded="false" aria-controls="requested-item-tooltip">i</button>` : ""}</div></td>
      <td class="item-brand-cell" data-label="Marca" hidden><input class="item-brand" aria-label="Marca" placeholder="Não informada" readonly></td>
      <td data-label="Qtd. total"><input class="item-quantity" aria-label="Quantidade total" type="number" min="1" step="1" inputmode="numeric" value="${quantity}" required></td>
      <td data-label="Qtd. entregue"><input class="item-delivered" aria-label="Quantidade entregue" type="number" min="0" max="${quantity}" step="1" inputmode="numeric" value="${deliveredQuantity}" required></td>
      <td class="edit-price-cell" data-label="Valor unitário"><span class="requested-price-field${linkedOrder || itemLocked ? " requested-field-locked" : ""}"><span class="requested-price-prefix" aria-hidden="true">R$</span><input class="item-price" aria-label="Valor unitário" type="number" min="0" step="0.01" value="${price}" required></span></td>
      <td class="line-total" data-label="Valor total">${money(item.valor_total ?? quantity * price)}</td>
      <td class="line-delivered" data-label="Valor entregue">${money(item.valor_entregue ?? deliveredQuantity * price)}</td>
      <td class="line-open" data-label="Valor em aberto">${money(item.valor_aberto ?? Math.max(0, quantity - deliveredQuantity) * price)}</td>
      <td data-label="Ações"><div class="item-actions"><button type="button" class="complete-item" aria-label="Marcar item como entregue" title="Marcar entrega completa">✓</button><button type="button" class="remove-item" aria-label="Remover item" title="Remover item">×</button></div></td>`;
    if (editingOrder) {
      const fullDescription = linkedOrder ? candidate?.fullDescription : candidate?.description;
      bindItemTooltip(
        row.querySelector(".item-info"),
        () => String(fullDescription || item.fullDescription || itemDescription(row) || "Descrição completa não cadastrada."),
        String(candidate?.unit || item.unidade || "")
      );
    }
    if (registeredItem) {
      row.querySelector(".item-description").readOnly = true;
      row.querySelector(".remove-item").disabled = true;
    }
    if (linkedOrder || exemption) {
      const description = row.querySelector(".item-description");
      description.readOnly = true;
      const selectedInput = document.createElement("input");
      selectedInput.type = "hidden";
      selectedInput.className = "item-catalog";
      selectedInput.value = itemId;
      description.before(selectedInput);
      row.querySelector(".item-brand-cell").hidden = !linkedOrder;
      row.querySelector(".item-brand").value = candidate?.brand || "";
      row.querySelector(".item-price").readOnly = !exemption;
      if (exemption) {
        row.querySelector(".item-delivered").readOnly = true;
        row.querySelector(".complete-item").disabled = true;
      }
    }
    if (editingOrder?.cancelamentos?.some((entry) => ["pendente", "aprovado"].includes(entry.status))) {
      row.querySelectorAll("input").forEach((input) => { input.readOnly = true; });
      row.querySelector(".complete-item").disabled = true;
      row.querySelector(".remove-item").disabled = true;
    }
    if (editingOrder) {
      const description = row.querySelector(".item-description");
      description.dataset.fullDescription = description.value;
      description.value = shortItemDescription(description.value, 20);
      if (!description.readOnly) {
        description.addEventListener("focus", () => { description.value = description.dataset.fullDescription; });
        description.addEventListener("input", () => { description.dataset.fullDescription = description.value; });
        description.addEventListener("blur", () => { description.value = shortItemDescription(description.dataset.fullDescription, 20); });
      }
    }
    $("itemsBody").appendChild(row);
    window.OrderData.bindUnitPriceInput(row.querySelector(".item-price"));
    row.querySelectorAll("input").forEach((input) => input.addEventListener("input", updateTotal));
    row.querySelector(".complete-item").addEventListener("click", () => {
      const quantity = row.querySelector(".item-quantity");
      if (!quantity.validity.valid || !quantity.value) {
        $("formError").textContent = "Informe uma quantidade total válida para marcar a entrega completa.";
        quantity.focus();
        return;
      }
      $("formError").textContent = "";
      row.querySelector(".item-delivered").value = quantity.value;
      updateTotal();
    });
    row.querySelector(".remove-item").addEventListener("click", () => {
      row.remove();
      $("formError").textContent = "";
      if (linkedOrder) syncTenderSupplier(true);
      renderItemSearch();
      updateTotal();
    });
    updateTotal();
  };
  const updateExemptionDesdobros = () => {
    const bulkTender = isBulkTenderOrder();
    const selectedTypes = [...$("itemsBody").rows].filter((row) => !bulkTender || Number(row.querySelector(".item-quantity").value) > 0).map((row) =>
      availableItems.find((item) => item.id === row.querySelector(".item-catalog")?.value)?.itemType);
    const needsAF = selectedTypes.some((type) => type === "material" || type === "patrimonio");
    const needsOS = selectedTypes.includes("servico");
    const unknownType = selectedTypes.some((type) => !["material", "patrimonio", "servico"].includes(type));
    const showAF = (exemption || bulkTender) && (needsAF || unknownType);
    const showOS = (exemption || bulkTender) && (needsOS || unknownType);
    $("exemptionDesdobros").classList.toggle("hidden", !exemption && !bulkTender);
    $("exemptionDesdobrosAFField").hidden = !showAF;
    $("exemptionDesdobrosOSField").hidden = !showOS;
    exemptionDesdobrosAF.setEnabled(showAF);
    exemptionDesdobrosOS.setEnabled(showOS);
  };
  const updateTotal = () => {
    let total = 0;
    let deliveredTotal = 0;
    let openTotal = 0;
    [...$("itemsBody").rows].forEach((row) => {
      const quantity = Number(row.querySelector(".item-quantity").value) || 0;
      const deliveredQuantity = Number(row.querySelector(".item-delivered").value) || 0;
      const price = Number(row.querySelector(".item-price").value) || 0;
      const canceled = Number(row.dataset.canceled) || 0;
      const itemTotal = Number((Math.max(0, quantity - canceled) * price).toFixed(2));
      const itemDelivered = Number((deliveredQuantity * price).toFixed(2));
      const itemOpen = Number((Math.max(0, quantity - canceled - deliveredQuantity) * price).toFixed(2));
      total += itemTotal;
      deliveredTotal += itemDelivered;
      openTotal += itemOpen;
      row.querySelector(".line-total").textContent = money(itemTotal);
      row.querySelector(".line-delivered").textContent = money(itemDelivered);
      row.querySelector(".line-open").textContent = money(itemOpen);
      row.querySelector(".item-delivered").max = String(Math.max(0, quantity - canceled));
    });
    $("formTotal").textContent = money(Number(total.toFixed(2)));
    $("formDelivered").textContent = money(Number(deliveredTotal.toFixed(2)));
    $("formOpen").textContent = money(Number(openTotal.toFixed(2)));
    updateExemptionDesdobros();
  };
  const syncTenderSupplier = (updateDocument = false) => {
    if (!editingOrder) return;
    const first = $("itemsBody").rows[0];
    const candidate = first && availableItems.find((entry) => entry.id === first.querySelector(".item-catalog")?.value);
    $("supplier").value = candidate?.supplierName || (first && editingOrder ? editingOrder.fornecedor : "");
    const previousCode = currentSupplierCode;
    currentSupplierCode = candidate?.supplierCode || (first && editingOrder ? editingOrder.codigo_fornecedor : "");
    if (updateDocument && previousCode !== currentSupplierCode) loadEditingSupplierDocument(editingOrder);
  };
  const renderItemSearch = () => {
    const results = $("itemSearchResults");
    results.replaceChildren();
    const normalize = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
    const query = normalize($("itemSearch").value.trim());
    if (isBulkTenderOrder()) {
      let visible = 0;
      [...$("itemsBody").rows].forEach((row) => {
        const id = row.querySelector(".item-catalog").value;
        const item = availableItems.find((candidate) => candidate.id === id);
        const searchable = item && `${item.description} ${item.fullDescription || ""} ${item.unit || ""} ${item.brand || ""} ${item.lot || ""} ${item.number || ""}`;
        row.hidden = Boolean(query && !normalize(searchable).includes(query));
        if (!row.hidden) visible++;
      });
      if (query && !visible) {
        const empty = document.createElement("p");
        empty.className = "field-hint";
        empty.textContent = "Nenhum item do pregão encontrado.";
        results.appendChild(empty);
      }
      return;
    }
    if (!query || !(linkedOrder || exemption)) return;
    const selected = new Set([...$("itemsBody").rows].map((row) => row.querySelector(".item-catalog")?.value));
    const matches = availableItems.filter((item) => normalize(exemption
      ? `${item.name} ${item.description || ""} ${item.unit}`
      : `${item.description} ${item.fullDescription || ""} ${item.unit} ${item.brand || ""} ${currentUser.role === "solicitador" ? "" : (item.supplierName || "")} ${item.lot} ${item.number}`).includes(query));
    if (!matches.length) {
      const empty = document.createElement("p");
      empty.className = "field-hint";
      empty.textContent = "Nenhum item encontrado.";
      results.appendChild(empty);
      return;
    }
    matches.forEach((candidate, index) => {
      const previousQuantity = editingOrder?.itens.find((old) => (old.tenderItemId || old.catalogItemId) === candidate.id)?.quantidade || 0;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn btn-secondary btn-small";
      button.disabled = selected.has(candidate.id);
      button.textContent = exemption ? `${candidate.name} (${candidate.unit})` :
        `Lote ${candidate.lot || "—"} / Item ${candidate.number || "—"} — ${candidate.description} (${candidate.unit}) — ${candidate.brand || "Marca não informada"}${currentUser.role === "solicitador" ? "" : ` — ${candidate.supplierName || "Sem vencedor"}`} — saldo: ${candidate.available + previousQuantity}`;
      if (button.disabled) button.textContent += " — já adicionado";
      button.addEventListener("click", () => {
        if (linkedOrder) {
          if (!candidate.supplierCode || typeof candidate.price !== "number") {
            $("formError").textContent = "Regularize o vencedor e o preço da licitação antes de usar este item.";
            return;
          }
          if (editingOrder && currentSupplierCode && currentSupplierCode !== candidate.supplierCode) {
            $("formError").textContent = "Cada pedido deve conter itens do mesmo fornecedor vencedor.";
            return;
          }
        }
        $("formError").textContent = "";
        addItemRow({ descricao: exemption ? candidate.name : candidate.description, quantidade: 1, quantidade_entregue: 0,
          valor_unitario: exemption ? 0 : candidate.price,
          ...(exemption ? { catalogItemId: candidate.id } : { tenderItemId: candidate.id }) });
        if (linkedOrder) syncTenderSupplier(true);
        $("itemSearch").value = "";
        results.replaceChildren();
        $("itemsBody").rows[$("itemsBody").rows.length - 1].querySelector(".item-quantity").focus();
      });
      const result = document.createElement("div");
      result.className = "item-search-result";
      const info = document.createElement("button");
      info.type = "button";
      info.className = "item-info";
      info.textContent = "i";
      info.setAttribute("aria-label", `Descrição completa de ${exemption ? candidate.name : candidate.description}`);
      info.setAttribute("aria-expanded", "false");
      info.setAttribute("aria-controls", `item-search-description-${index}`);
      const detail = document.createElement("div");
      detail.id = `item-search-description-${index}`;
      detail.className = "item-search-description";
      detail.hidden = true;
      window.OrderData.renderItemDescription(detail,
        (exemption ? candidate.description : candidate.fullDescription) || (exemption ? candidate.name : candidate.description) || "Descrição completa não cadastrada.",
        candidate.unit);
      let expanded = false;
      info.addEventListener("pointerenter", (event) => {
        if (event.pointerType === "touch") return;
        detail.className = "requested-item-detail";
        detail.hidden = false;
        window.OrderData.positionDescriptionTooltip(detail, event.clientX, event.clientY);
      });
      info.addEventListener("pointermove", (event) => {
        if (event.pointerType !== "touch" && detail.className === "requested-item-detail") {
          window.OrderData.positionDescriptionTooltip(detail, event.clientX, event.clientY);
        }
      });
      info.addEventListener("pointerleave", () => {
        detail.className = "item-search-description";
        detail.hidden = !expanded;
      });
      info.addEventListener("wheel", (event) => {
        if (detail.className === "requested-item-detail") window.OrderData.scrollDescriptionTooltip(detail, event);
      }, { passive: false });
      info.addEventListener("click", () => {
        expanded = !expanded;
        if (detail.className !== "requested-item-detail") detail.hidden = !expanded;
        info.setAttribute("aria-expanded", String(expanded));
      });
      result.append(button, info, detail);
      results.appendChild(result);
    });
  };
  const updateItemSearchMode = () => {
    const catalogMode = linkedOrder || exemption;
    const protectedItems = editingOrder?.cancelamentos?.some((entry) => ["pendente", "aprovado"].includes(entry.status));
    const newCatalogMode = isNewCatalogOrder();
    $("itemSearchField").hidden = !catalogMode || Boolean(protectedItems);
    $("itemSearchLabel").textContent = isBulkTenderOrder() ? "Filtrar itens do pregão" : "Pesquisar item";
    $("itemSearch").placeholder = isBulkTenderOrder() ? "Filtrar itens listados do pregão" : "Digite para pesquisar itens";
    $("addItemBtn").hidden = catalogMode;
    $("orderForm").classList.toggle("editing-order", Boolean(editingOrder));
    $("itemsTable").classList.toggle("requested-items-table", newCatalogMode);
    $("itemsTable").classList.toggle("edit-items-table", Boolean(editingOrder));
    $("itemsHeader").innerHTML = newCatalogMode
      ? `<th class="requested-index-column">Lote</th><th class="requested-index-column">Item</th><th class="requested-description-column">Descrição resumida</th>${linkedOrder ? "<th class=\"requested-balance-column\">Saldo atual</th>" : ""}<th class="requested-quantity-column">Qtd. pedido</th><th class="requested-price-column">Preço unitário</th><th class="requested-total-column">Preço total</th><th class="requested-reset-column">Redefinir</th>`
      : editingOrder
        ? `<th class="requested-index-column">Lote</th><th class="requested-index-column">Item</th><th>Descrição do item</th><th class="edit-brand-column" ${linkedOrder ? "" : "hidden"}>Marca</th><th class="quantity-col">Qtd. total</th><th class="quantity-col">Qtd. entregue</th><th class="price-col">Valor unitário</th><th class="total-col">Valor total</th><th class="total-col">Valor entregue</th><th class="total-col">Valor em aberto</th><th class="edit-actions-column">Ações</th>`
      : `<th>Descrição do item</th><th ${linkedOrder ? "" : "hidden"}>Marca</th><th class="quantity-col">Qtd. total</th><th class="quantity-col">Qtd. entregue</th><th class="price-col">Valor unitário</th><th class="total-col">Valor total</th><th class="total-col">Valor entregue</th><th class="total-col">Valor em aberto</th><th>Ações</th>`;
    $("itemSearch").value = "";
    $("itemSearchResults").replaceChildren();
  };
  $("itemSearch").addEventListener("input", renderItemSearch);
  const renderComments = (comments) => {
    const list = $("commentsList");
    window.CommentUI.render(list, comments, "Nenhum comentário registrado.");
    list.scrollTop = list.scrollHeight;
  };
  const addComment = () => {
    const text = $("commentText").value.trim();
    if (!text) return;
    newComments.push({ texto: text, autor: currentUser.username, autor_nome: currentUser.displayName, autor_tipo: currentUser.role, data: new Date().toISOString() });
    $("commentText").value = "";
    const existing = orders.find((order) => order.id === editingId);
    renderComments([...(existing ? existing.comentarios : []), ...newComments]);
  };
  const setFormOrder = (order) => {
    $("orderDate").value = order.data;
    $("deliveryLocation").value = order.deliveryLocationId || "";
    $("pickupRequiredField").classList.toggle("hidden", !canConfigurePickup(order));
    $("pickupRequired").checked = Boolean(order.pickupRequired);
    $("pickupName").value = order.pickupLocation?.name || "";
    $("pickupCep").value = order.pickupLocation?.cep || "";
    $("pickupNumber").value = order.pickupLocation?.number || "";
    $("pickupAddress").value = order.pickupLocation?.address || "";
    $("pickupComplement").value = order.pickupLocation?.complement || "";
    updatePickupFields();
    if (order.pickupRequired && order.pickupLocation) renderPickupPreview(order.pickupLocation);
    if (exemption) {
      exemptionDesdobrosAF.set(order.desdobrosAF || []);
      exemptionDesdobrosOS.set(order.desdobrosOS || []);
    } else {
      desdobroFields.set(order.desdobros || []);
    }
    $("deliveryDeadline").value = order.data_entrega || estimateDeadline(order.data);
    $("orderDescription").value = order.descricao;
    $("supplier").value = order.fornecedor;
    currentSupplierCode = order.codigo_fornecedor || "";
    $("afNumber").value = order.AF;
    $("documentType").value = order.tipo_documento;
    updateDocumentLabels();
    const systemCreator = order.creatorName === "🤖 Sistema";
    $("orderCreatorIcon").textContent = systemCreator ? "🤖" : "👤";
    $("orderCreatorName").textContent = systemCreator ? "Sistema" : (order.creatorName || "Criador não informado");
    $("orderCreatorDepartment").textContent = order.departmentName || "Departamento não informado";
    $("orderCreator").classList.remove("hidden");
    $("itemsBody").innerHTML = "";
    order.itens.forEach(addItemRow);
    renderComments(order.comentarios);
  };
  const setEditSupplierFields = (show) => {
    for (const id of ["supplier", "supplierDocument"]) {
      $(id).closest(".field").hidden = !show;
    }
    $("supplier").required = show;
  };
  const updateDocumentLabels = () => {
    const type = $("documentType").value;
    $("orderItemsTitle").textContent = ["AF", "OS"].includes(type) ? `Itens da ${type}` : "Itens do pedido";
    $("afNumberLabel").textContent = ["AF", "OS"].includes(type) ? `Número da ${type}` : "Número da AF/OS (opcional)";
  };
  const canConfigurePickup = (order) => Boolean(order?.identificado && !order.pedidoPai && ["AF", "OS"].includes(order.tipo_documento));
  const canEditOrderDepartment = (order) => Boolean(order?.identificado && !order.pedidoPai && ["AF", "OS"].includes(order.tipo_documento));
  const clearPickupPreview = () => {
    window.DeliveryMap?.clear($("pickupLocationPreview"));
    $("pickupLocationPreview").replaceChildren();
    $("pickupLocationPreview").classList.add("hidden");
  };
  const renderPickupPreview = (location) => {
    const preview = $("pickupLocationPreview");
    preview.classList.remove("hidden");
    if (!window.DeliveryMap?.render) {
      $("pickupCepStatus").textContent = "Não foi possível carregar a prévia do mapa.";
      return false;
    }
    window.DeliveryMap.render(preview, {
      name: location.name,
      description: window.OrderData.pickupLocationDescription(location)
    }, "Local de coleta", { eager: true, onStatus: (message) => { $("pickupCepStatus").textContent = message; } });
    return true;
  };
  const updatePickupFields = () => {
    const enabled = canConfigurePickup(editingOrder) && $("pickupRequired").checked;
    $("pickupLocationFields").classList.toggle("hidden", !enabled);
    for (const id of ["pickupName", "pickupCep", "pickupNumber", "pickupAddress"]) {
      $(id).required = enabled;
    }
    if (!enabled) {
      pickupPreviewSequence++;
      clearPickupPreview();
      $("pickupCepStatus").textContent = "";
    }
  };
  const suggestSupplierPickup = () => {
    if (!$("pickupRequired").checked || !editingSupplier || editingSupplier.code !== currentSupplierCode ||
        !["address", "cep", "number", "complement"].some((key) => editingSupplier[key]) ||
        ["pickupName", "pickupCep", "pickupNumber", "pickupAddress", "pickupComplement"].some((id) => $(id).value.trim())) return;
    $("pickupName").value = editingSupplier.name || "";
    $("pickupCep").value = editingSupplier.cep || "";
    $("pickupNumber").value = editingSupplier.number || "";
    $("pickupAddress").value = editingSupplier.address || "";
    $("pickupComplement").value = editingSupplier.complement || "";
    $("pickupCepStatus").textContent = "Endereço sugerido do fornecedor. Confira e edite os dados necessários.";
  };
  const invalidatePickupPreview = () => {
    pickupPreviewSequence++;
    clearPickupPreview();
    $("pickupCepStatus").textContent = "";
  };
  $("pickupRequired").addEventListener("change", () => {
    updatePickupFields();
    suggestSupplierPickup();
  });
  ["pickupName", "pickupCep", "pickupNumber", "pickupAddress", "pickupComplement"].forEach((id) => {
    $(id).addEventListener("input", invalidatePickupPreview);
  });
  window.OrderData.bindCepAddress?.($("pickupCep"), $("pickupAddress"), $("pickupCepStatus"));
  $("pickupPreviewButton").addEventListener("click", async () => {
    $("pickupCepStatus").textContent = "";
    const cep = $("pickupCep").value.trim();
    const number = $("pickupNumber").value.trim();
    if (!/^\d{8}$/.test(cep.replace(/\D/g, "")) || !/^\d{1,12}$/.test(number) ||
        !$("pickupName").value.trim()) {
      $("pickupCepStatus").textContent = "Informe o local, um CEP válido e o número antes de exibir a prévia.";
      return;
    }
    const sequence = ++pickupPreviewSequence;
    $("pickupPreviewButton").disabled = true;
    try {
      if (!$("pickupAddress").value.trim()) {
        $("pickupCepStatus").textContent = "Consultando CEP...";
        let timer;
        try {
          const cepData = await Promise.race([
            window.OrderData.lookupCep(cep),
            new Promise((resolve, reject) => {
              timer = setTimeout(() => reject(new Error("A consulta do CEP demorou demais. Informe o endereço manualmente.")), 10000);
            })
          ]);
          if (sequence !== pickupPreviewSequence || !$("pickupRequired").checked) return;
          if (!$("pickupAddress").value.trim() && cepData.logradouro) $("pickupAddress").value = window.OrderData.cepAddress(cepData);
        } finally { clearTimeout(timer); }
      }
      if (!$("pickupAddress").value.trim()) throw new Error("CEP sem logradouro. Informe o endereço manualmente.");
      const location = {
        name: $("pickupName").value.trim(),
        cep: window.OrderData.formatCep(cep),
        number,
        address: $("pickupAddress").value.trim(),
        complement: $("pickupComplement").value.trim()
      };
      renderPickupPreview(location);
    } catch (error) {
      if (sequence === pickupPreviewSequence) $("pickupCepStatus").textContent = error.message || "Não foi possível consultar o CEP.";
    } finally {
      $("pickupPreviewButton").disabled = false;
    }
  });
  $("documentType").addEventListener("change", () => {
    if (!editingOrder) return;
    updateDocumentLabels();
  });
  const loadEditingSupplierDocument = async (order) => {
    const sequence = ++supplierDocumentSequence;
    const code = currentSupplierCode;
    const status = $("supplierDocumentStatus");
    const fallback = code === order.codigo_fornecedor ? order.cnpj_fornecedor : "";
    editingSupplier = null;
    $("supplierDocument").value = "";
    status.textContent = "";
    try {
      if (!code) throw new Error("Fornecedor vinculado não encontrado.");
      const suppliers = await request("/api/suppliers", { auth: true });
      if (sequence !== supplierDocumentSequence) return;
      if (!Array.isArray(suppliers)) throw new Error("A API retornou uma lista de fornecedores inválida.");
      const supplier = suppliers.find((entry) => entry.code === code);
      editingSupplier = supplier || null;
      suggestSupplierPickup();
      if (!supplier?.cnpj) throw new Error("CPF/CNPJ do fornecedor vinculado não encontrado no cadastro.");
      $("supplierDocument").value = formatTaxDocument(supplier.cnpj);
    } catch (error) {
      if (sequence !== supplierDocumentSequence) return;
      if (fallback) $("supplierDocument").value = formatTaxDocument(fallback);
      status.textContent = `Não foi possível carregar o CPF/CNPJ do fornecedor: ${error.message}`;
    }
  };
  const renderTenderItemRows = (preserve = false) => {
    const quantities = new Map();
    if (preserve) {
      [...$("itemsBody").rows].forEach((row) => {
        quantities.set(row.querySelector(".item-catalog").value, row.querySelector(".item-quantity").value);
      });
    }
    $("itemsBody").replaceChildren();
    
    const tender = tenderOption($("orderTender").value);
    const atas = Array.isArray(tender?.atas) ? tender.atas : [];
    const today = localDate();
    const expiredSupplierIds = new Set(atas.filter(ata => ata.expiresOn && ata.expiresOn <= today).map(ata => ata.supplierId));
    
    availableItems.filter((item) => item.supplierCode).forEach((item) => {
      const quantity = quantities.has(item.id) ? quantities.get(item.id) : "";
      const isExpiredAta = expiredSupplierIds.has(item.supplierId);
      
      addItemRow({
        tenderItemId: item.id,
        descricao: item.description,
        quantidade: quantity,
        quantidade_entregue: 0,
        valor_unitario: item.price
      });
      
      if (isExpiredAta) {
        const row = $("itemsBody").lastElementChild;
        row.style.opacity = "0.6";
        row.querySelectorAll("input").forEach(input => { input.disabled = true; });
        row.querySelectorAll("button").forEach(btn => { btn.disabled = true; });
      }
    });
    renderItemSearch();
  };
  const updateNewOrderSupplierFields = () => {
    for (const id of ["supplier", "supplierDocument", "orderDescription", "afNumber"]) $(id).closest(".field").hidden = true;
    $("supplier").required = false;
    $("orderDescription").required = false;
    $("documentTypeField").classList.add("hidden");
    $("documentType").required = false;
    $("standardDesdobroField").classList.add("hidden");
    desdobroFields.setEnabled(false);
  };
  const refreshAvailability = async () => {
    const sequence = ++availabilitySequence;
    availableItems = [];
    $("itemsBody").replaceChildren();
    $("itemSearch").value = "";
    $("itemSearchResults").replaceChildren();
    if (linkedOrder) syncTenderSupplier();
    updateTotal();
    const tenderId = $("orderTender").value;
    const departmentId = $("orderDepartment").value;
    if (!tenderId || !departmentId) {
      $("availabilityStatus").textContent = "Selecione a licitação e o departamento para escolher os itens.";
      if (editingOrder) setFormOrder(editingOrder);
      return;
    }
    $("availabilityStatus").textContent = "Consultando saldos...";
    try {
      const result = await request(`/api/tenders/${encodeURIComponent(tenderId)}/availability?departmentId=${encodeURIComponent(departmentId)}`, { auth: true });
      if (sequence !== availabilitySequence) return;
      availableItems = result;
      if (isBulkTenderOrder()) {
        const supplierItems = result.filter((item) => item.supplierCode);
        $("availabilityStatus").textContent = supplierItems.length
          ? "Informe quantidades inteiras; materiais e patrimônio geram AF, serviços geram OS. Informe os desdobros de cada tipo selecionado."
          : "Não há itens com fornecedor cadastrado disponíveis para este departamento.";
        renderTenderItemRows();
      } else {
        $("availabilityStatus").textContent = result.length ? "Pesquise e adicione os itens. O saldo é conferido novamente ao salvar." : "Não há itens disponíveis para este departamento.";
      }
      if (editingOrder) {
        setFormOrder(editingOrder);
        if (editingOrder.itens.some((item) => !result.some((candidate) => candidate.id === (item.tenderItemId || item.catalogItemId)))) {
          $("availabilityStatus").textContent = "Um item do pedido não está disponível na licitação. Regularize a licitação antes de salvar.";
        }
      }
    } catch (error) {
      if (sequence === availabilitySequence) {
        if (editingOrder) setFormOrder(editingOrder);
        $("availabilityStatus").textContent = error.message;
      }
    }
  };
  const tenderLabel = (tender) => [tender?.number, tender?.name].filter(Boolean).join(" - ");
  const tenderOption = (id) => knownTenders.find((tender) => tender.id === id);
  const tenderExpired = (tender) => Boolean(tender?.expiresOn && /^\d{4}-\d{2}-\d{2}$/.test(tender.expiresOn) &&
    tender.expiresOn <= localDate());
  const sortByName = (entries) => [...entries].sort((first, second) =>
    first.name.localeCompare(second.name, "pt-BR", { sensitivity: "base" }) || first.id.localeCompare(second.id));
  const setCatalogOptions = (select, placeholder, entries, selected = select.value) => {
    const unavailable = Boolean(selected && !entries.some((entry) => entry.id === selected));
    select.replaceChildren(new Option(placeholder, ""), ...entries.map((entry) => new Option(entry.name, entry.id)));
    if (unavailable) {
      select.appendChild(new Option("Seleção anterior indisponível", selected));
    }
    select.value = selected;
    return unavailable;
  };
  const tenderAllowsDepartment = (tender, departmentId) =>
    !departmentId || !tender.departmentIds?.length || tender.departmentIds.includes(departmentId);
  const tenderOptions = (tenders, order, departmentId) => sortByName(tenders.filter((tender) =>
    (order || (tender.canCreateOrders && !tenderExpired(tender))) && (order || tenderAllowsDepartment(tender, departmentId))
  )).map((tender) => ({ ...tender, name: tenderLabel(tender) }));
  const locationOptions = (locations) => sortByName(locations)
    .map((location) => ({ ...location, name: window.OrderData.deliveryLocationLabel(location) }));
  const updateCatalogOptions = (user, order, tenders, departments, locations, initial = false) => {
    deliveryLocations = locations;
    knownTenders = tenders;
    const selectedDepartment = $("orderDepartment").value;
    const tenderUnavailable = setCatalogOptions($("orderTender"), "Selecione uma licitação",
      tenderOptions(tenders, order, selectedDepartment));
    const allowed = user.role === "solicitador" ? departments.filter((department) => user.departmentIds.includes(department.id)) : departments;
    knownDepartments = allowed;
    const departmentUnavailable = setCatalogOptions($("orderDepartment"), "Selecione um departamento", sortByName(allowed),
      initial && order ? order.departmentId || "" : $("orderDepartment").value);
    const locationUnavailable = setCatalogOptions($("deliveryLocation"), "Selecione um local",
      locationOptions(locations));
    return tenderUnavailable || departmentUnavailable || locationUnavailable;
  };
  const updateTenderOptionsForDepartment = () => {
    const departmentId = $("orderDepartment").value;
    const selectedId = $("orderTender").value;
    const selected = tenderOption(selectedId);
    const expired = !editingOrder && selected && tenderExpired(selected);
    const disallowed = !editingOrder && selected && (expired || !tenderAllowsDepartment(selected, departmentId));
    if (disallowed) $("orderTender").value = "";
    setCatalogOptions($("orderTender"), "Selecione uma licitação",
      tenderOptions(knownTenders, editingOrder, departmentId));
    if (!disallowed) return true;
    availableItems = [];
    $("itemsBody").replaceChildren();
    updateTotal();
    $("availabilityStatus").textContent = expired
      ? "Pregões expirados não estão disponíveis para novos pedidos."
      : "O pregão selecionado não está autorizado para este departamento.";
    return false;
  };
  const initializeCatalog = async (user, order) => {
    const [tenders, departments, locations] = await Promise.all([
      request("/api/tenders", { auth: true }), window.DepartmentData.load(), request("/api/delivery-locations", { auth: true })
    ]);
    updateCatalogOptions(user, order, tenders, departments, locations, true);
    const initialTenderUnavailable = !order && initialTenderId && !tenders.some((tender) =>
      tender.id === initialTenderId && tender.canCreateOrders && !tenderExpired(tender) &&
      (!$("orderDepartment").value || !tender.departmentIds?.length || tender.departmentIds.includes($("orderDepartment").value)));
    if (!order && initialTenderId && !initialTenderUnavailable) $("orderTender").value = initialTenderId;
    $("orderTender").required = true;
    $("orderDepartment").required = true;
    $("deliveryLocation").required = true;
    $("supplier").readOnly = true;
    $("supplierDocument").closest(".field").hidden = true;
    if (order) {
      $("orderTender").value = order.tenderId;
      $("orderDepartment").value = order.departmentId;
      $("deliveryLocation").value = order.deliveryLocationId || "";
      $("orderTender").disabled = true;
      $("orderDepartment").disabled = !canEditOrderDepartment(order);
      $("deliveryLocation").disabled = true;
    }
    await refreshAvailability();
    if (initialTenderUnavailable) $("availabilityStatus").textContent = "O pregão selecionado não está disponível para novos pedidos. Escolha outra licitação.";
  };
  window.addEventListener("authchange", () => {
    $("orderAuthNotice").hidden = Boolean(sessionStorage.getItem("kova_token"));
    if (!sessionStorage.getItem("kova_token")) {
      $("createPanel").classList.add("hidden");
      $("accessMessage").textContent = "Sua sessão terminou. Entre novamente para criar ou editar pedidos.";
      $("accessMessage").classList.remove("hidden");
    }
  });
  const initialize = async () => {
    $("orderAuthNotice").hidden = Boolean(sessionStorage.getItem("kova_token"));
    if (!sessionStorage.getItem("kova_token")) {
      $("accessMessage").textContent = "Entre com uma conta autorizada para criar ou editar pedidos.";
      return;
    }
    try {
      const user = await request("/api/me", { auth: true });
      currentUser = user;
      sessionStorage.setItem("kova_user", user.username);
      sessionStorage.setItem("kova_role", user.role);
      window.dispatchEvent(new Event("authchange"));
      if (!(editingId ? ["comprador", "administrador"].includes(user.role) : ["solicitador", "comprador", "administrador"].includes(user.role))) {
        $("accessMessage").textContent = editingId
          ? "Somente compradores podem editar pedidos."
          : "Somente compradores e solicitadores podem criar pedidos.";
        return;
      }
      if (editingId) orders = await loadOrders();
      if (editingId) {
        $("orderOriginField").classList.add("hidden");
        const order = orders.find((candidate) => candidate.id === editingId);
        if (!order) throw new Error(`O pedido ${editingId} não foi encontrado.`);
        editingOrder = order;
        exemption = order.origem === "dispensa";
        linkedOrder = Boolean(order.tenderId);
        $("documentTypeField").classList.remove("hidden");
        $("documentType").required = true;
        $("standardDesdobroField").classList.toggle("hidden", exemption);
        desdobroFields.setEnabled(!exemption);
        setEditSupplierFields(true);
        $("supplierDocument").readOnly = true;
        if (isIssuedDocument()) {
          $("supplier").readOnly = true;
          $("documentType").disabled = true;
        }
        if (order.cancelamentos?.some((entry) => ["pendente", "aprovado"].includes(entry.status))) {
          $("addItemBtn").disabled = true;
        }
        updateItemSearchMode();
        $("pageTitle").textContent = order.identificado ? window.OrderData.displayOrderLabel(order) : `Editar ${window.OrderData.orderLabel(order)}`;
        $("submitOrder").textContent = "Salvar alterações";
        const generatedAf = Boolean(order.dispensaId) && order.identificado && order.tipo_documento === "AF";
        const hasDeliveredItems = order.itens.some((item) => Number(item.quantidade_entregue || 0) > 0);
        $("deleteOrder").hidden = exemption
          ? !["comprador", "administrador"].includes(user.role)
          : Boolean(order.pedidoPai) || hasDeliveredItems || (Boolean(order.dispensaId) && !generatedAf);
        if (linkedOrder) await initializeCatalog(user, order);
        else {
          $("tenderField").hidden = true;
          if (canEditOrderDepartment(order)) {
            knownDepartments = await window.DepartmentData.load();
            setCatalogOptions($("orderDepartment"), "Selecione um departamento", sortByName(knownDepartments), order.departmentId || "");
            $("orderDepartment").required = true;
            $("orderDepartment").disabled = false;
          } else {
            $("orderDepartment").replaceChildren(new Option(order.departmentName || "Departamento não informado", order.departmentId || ""));
            $("orderDepartment").disabled = true;
          }
          if (order.dispensaId) {
            deliveryLocations = await request("/api/delivery-locations", { auth: true });
            setCatalogOptions($("deliveryLocation"), "Selecione um local",
              locationOptions(deliveryLocations));
          }
          if (order.itens.some((item) => item.catalogItemId)) {
            try {
              const items = await request("/api/catalog-items", { auth: true });
              if (!Array.isArray(items)) throw new Error("A API retornou uma lista de itens inválida.");
              availableItems = items;
            } catch (error) {
              $("availabilityStatus").textContent = `Não foi possível carregar as descrições completas: ${error.message}`;
            }
          }
          setFormOrder(order);
        }
        $("supplierDocument").closest(".field").hidden = false;
        await loadEditingSupplierDocument(order);
        if (order.dispensaId || order.status === "concluido") {
          $("addItemBtn").disabled = true;
          [...$("itemsBody").rows].forEach((row) => {
            row.querySelector(".remove-item").disabled = true;
            if (order.status === "concluido") {
              row.querySelector(".item-quantity").readOnly = true;
              row.querySelector(".item-delivered").readOnly = true;
              row.querySelector(".complete-item").disabled = true;
            }
          });
        }
        if ($("addItemBtn").disabled) {
          $("availabilityStatus").textContent = order.dispensaId
            ? "Os itens da AF/OS de dispensa não podem ser adicionados ou removidos."
            : order.status === "concluido"
              ? "As quantidades de um pedido finalizado não podem ser alteradas."
              : "Os itens são preservados enquanto houver cancelamentos pendentes ou aprovados.";
        }
      } else {
        $("orderDate").value = localDate();
        $("deliveryDeadline").value = estimateDeadline($("orderDate").value);
        renderComments([]);
        updateItemSearchMode();
        updateNewOrderSupplierFields();
        await initializeCatalog(user);
      }
      $("accessMessage").classList.add("hidden");
      $("createPanel").classList.remove("hidden");
      catalogReady = true;
      if (editingOrder) await supplierShare.load(editingOrder);
    } catch (error) {
      $("accessMessage").textContent = error.message || "Não foi possível verificar o acesso.";
    }
  };
  const refreshCatalog = async () => {
    if (!catalogReady || !sessionStorage.getItem("kova_token") || (!linkedOrder && !exemption)) return;
    const sequence = ++catalogRefreshSequence;
    const availability = availabilitySequence;
    const isExemption = exemption;
    const tenderId = $("orderTender").value;
    const departmentId = $("orderDepartment").value;
    try {
      const [tenders, departments, locations, candidates] = await Promise.all([
        request("/api/tenders", { auth: true }), window.DepartmentData.load(), request("/api/delivery-locations", { auth: true }),
        isExemption ? request("/api/catalog-items", { auth: true }) :
          tenderId && departmentId ? request(`/api/tenders/${encodeURIComponent(tenderId)}/availability?departmentId=${encodeURIComponent(departmentId)}`, { auth: true }) : Promise.resolve(null)
      ]);
      if (sequence !== catalogRefreshSequence || !sessionStorage.getItem("kova_token")) return;
      const unavailable = updateCatalogOptions(currentUser, editingOrder, tenders, departments, locations);
      if (availability !== availabilitySequence || isExemption !== exemption || tenderId !== $("orderTender").value || departmentId !== $("orderDepartment").value) return;
      if (candidates) {
        availableItems = candidates;
        const changed = [...$("itemsBody").rows].some((row) => {
          const item = candidates.find((candidate) => candidate.id === row.querySelector(".item-catalog")?.value);
          return !item || (!isExemption && (item.price !== Number(row.querySelector(".item-price").value) ||
            (item.brand || "") !== row.querySelector(".item-brand").value ||
            item.description !== itemDescription(row) || (editingOrder && item.supplierCode !== currentSupplierCode)));
        });
        if (changed) $("availabilityStatus").textContent = "Os dados de um item foram alterados ou removidos. Revise os itens antes de salvar.";
        else $("availabilityStatus").textContent = isExemption ? "Pesquise e adicione itens; informe o preço unitário estimado para cada um."
          : isBulkTenderOrder() ? "Informe quantidades inteiras nos itens que deseja pedir. O saldo é conferido novamente ao salvar."
            : candidates.length ? "Pesquise e adicione os itens. O saldo é conferido novamente ao salvar." : "Não há itens com limite para este departamento.";
        if (isBulkTenderOrder()) renderTenderItemRows(true);
        else renderItemSearch();
      }
      if (unavailable) $("availabilityStatus").textContent = "Um cadastro selecionado não está mais disponível. Revise as seleções antes de salvar.";
    } catch (error) {
      if (sequence === catalogRefreshSequence) {
        const message = `Não foi possível atualizar os cadastros: ${error.message}`;
        if (typeof window.showSystemToast === "function") window.showSystemToast(message, "error");
        else $("formError").textContent = message;
      }
    }
  };
  window.addEventListener("focus", refreshCatalog);
  window.addEventListener("catalogimport", refreshCatalog);

  const changeOrigin = async () => {
    exemption = $("orderOrigin").value === "dispensa";
    linkedOrder = !exemption;
    $("formError").textContent = "";
    updateItemSearchMode();
    const sequence = ++availabilitySequence;
    $("tenderField").classList.toggle("hidden", exemption);
    $("standardDesdobroField").classList.add("hidden");
    desdobroFields.setEnabled(false);
    $("exemptionTitleField").classList.toggle("hidden", !exemption);
    $("exemptionTitle").required = exemption;
    $("orderTender").required = !exemption;
    updateNewOrderSupplierFields();
    $("exemptionDocuments").classList.toggle("hidden", !exemption);
    $("exemptionDesdobros").classList.toggle("hidden", !exemption);
    $("createCatalogItem").classList.toggle("hidden", !exemption);
    for (const id of ["exemptionTerm", "exemptionBudget", "exemptionDemand"]) $(id).required = exemption;
    $("itemsBody").replaceChildren();
    availableItems = [];
    updateExemptionDesdobros();
    updateTotal();
    if (!exemption) { await refreshAvailability(); return; }
    $("availabilityStatus").textContent = "Carregando itens do catálogo...";
    try {
      const items = await request("/api/catalog-items", { auth: true });
      if (!exemption || sequence !== availabilitySequence) return;
      availableItems = items;
      $("availabilityStatus").textContent = "Pesquise e adicione itens; informe o preço unitário estimado para cada um.";
    } catch (error) { if (sequence === availabilitySequence) $("availabilityStatus").textContent = error.message; }
  };
  $("orderOrigin").addEventListener("change", changeOrigin);
  $("orderTender").addEventListener("change", () => {
    if (!exemption && updateTenderOptionsForDepartment()) refreshAvailability();
  });
  $("orderDepartment").addEventListener("change", () => {
    if (!editingOrder) {
      const locationId = knownDepartments.find((department) => department.id === $("orderDepartment").value)?.defaultDeliveryLocationId;
      $("deliveryLocationStatus").textContent = "";
      if (locationId && deliveryLocations.some((location) => location.id === locationId)) {
        $("deliveryLocation").value = locationId;
        automaticLocation = locationId;
      } else {
        if (automaticLocation && $("deliveryLocation").value === automaticLocation) $("deliveryLocation").value = "";
        automaticLocation = "";
        if (locationId) $("deliveryLocationStatus").textContent = "O endereço padrão deste departamento não está disponível. Selecione outro local.";
      }
    }
    if (!editingOrder && !exemption && updateTenderOptionsForDepartment()) refreshAvailability();
  });
  $("deliveryLocation").addEventListener("change", () => {
    automaticLocation = "";
    $("deliveryLocationStatus").textContent = "";
  });
  $("createCatalogItem").addEventListener("click", async () => {
    $("catalogItemError").textContent = "";
    $("formError").textContent = "";
    try {
      const [units, natures] = await Promise.all([
        request("/api/units", { auth: true }),
        request("/api/item-natures", { auth: true })
      ]);
      setCatalogOptions($("catalogItemUnit"), "Selecione uma unidade", units);
      setCatalogOptions($("catalogItemNature"), "Sem natureza", natures.map((nature) => ({
        ...nature, name: window.OrderData.natureLabel(nature)
      })));
      $("catalogItemDialog").showModal();
    } catch (error) { $("formError").textContent = error.message; }
  });
  $("closeCatalogItem").addEventListener("click", () => $("catalogItemDialog").close());
  $("catalogItemForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.currentTarget.querySelector('button[type="submit"]');
    button.disabled = true;
    $("catalogItemError").textContent = "";
    try {
      const name = $("catalogItemName").value.trim();
      const itemType = $("catalogItemType").value;
      if (!["material", "servico", "patrimonio"].includes(itemType)) throw new Error("Selecione o tipo do item.");
      const item = await request("/api/catalog-items", { method: "POST", auth: true, body: JSON.stringify({
        name, abbreviation: name.slice(0, 20), unitId: $("catalogItemUnit").value,
        natureId: $("catalogItemNature").value, description: $("catalogItemDescription").value.trim(), itemType
      }) });
      if (item?.itemType !== itemType) throw new Error("A API não confirmou o tipo do item. Atualize a API e verifique o cadastro.");
      availableItems.push(item);
      $("itemSearch").value = item.name;
      renderItemSearch();
      $("catalogItemForm").reset();
      $("catalogItemDialog").close();
    } catch (error) { $("catalogItemError").textContent = error.message; }
    finally { button.disabled = false; }
  });
  $("addItemBtn").addEventListener("click", () => {
    if ((linkedOrder || exemption) && !availableItems.length) {
      $("formError").textContent = "Selecione uma licitação e um departamento com itens disponíveis.";
      return;
    }
    $("formError").textContent = "";
    addItemRow();
  });
  $("addCommentBtn").addEventListener("click", addComment);
  $("deleteOrder").addEventListener("click", async () => {
    if (!editingOrder) return;
    const deletingExemption = editingOrder.origem === "dispensa";
    const confirmation = deletingExemption
      ? `Excluir ${window.OrderData.orderLabel(editingOrder)} permanentemente? Todas as AF/OS geradas e os documentos da dispensa também serão excluídos. A exclusão não é permitida se houver entregas, notas fiscais ou histórico de cancelamento.`
      : `Excluir ${window.OrderData.orderLabel(editingOrder)} permanentemente? Os comentários serão apagados e o saldo reservado retornará à licitação.`;
    if (!window.confirm(confirmation)) return;
    $("formError").textContent = "";
    $("deleteOrder").disabled = true;
    $("submitOrder").disabled = true;
    try {
      const endpoint = deletingExemption ? "/api/exemptions/" : "/api/orders/";
      await request(`${endpoint}${encodeURIComponent(editingOrder.id)}`, {
        method: "DELETE", auth: true, body: JSON.stringify({ versao: editingOrder.versao })
      });
      window.alert(deletingExemption
        ? "Dispensa e AF/OS vinculadas excluídas com sucesso."
        : "Pedido excluído com sucesso.");
      window.location.href = "pedidos.html";
    } catch (error) {
      $("formError").textContent = error.message || "Não foi possível excluir o pedido.";
    } finally {
      $("deleteOrder").disabled = false;
      $("submitOrder").disabled = false;
    }
  });
  const resetForm = () => {
    $("orderForm").reset();
    automaticLocation = "";
    $("deliveryLocationStatus").textContent = "";
    desdobroFields.set();
    exemptionDesdobrosAF.set();
    exemptionDesdobrosOS.set();
    $("orderDate").value = localDate();
    $("deliveryDeadline").value = estimateDeadline($("orderDate").value);
    currentSupplierCode = "";
    $("itemsBody").innerHTML = "";
    updateTotal();
    newComments = [];
    renderComments([]);
    availableItems = [];
    $("itemSearch").value = "";
    $("itemSearchResults").replaceChildren();
    $("availabilityStatus").textContent = "Selecione a licitação e o departamento para escolher os itens.";
  };
  const showOrderSlips = (saved, tender, location, createdDate) => {
    if (!tender || !location || !saved.departmentName || !Array.isArray(saved.desdobros) ||
      !Array.isArray(saved.subPedidosDetalhes) || !saved.subPedidosDetalhes.length ||
      saved.subPedidosDetalhes.some((child) => !child.fornecedor || !Number.isFinite(child.total) || !Array.isArray(child.desdobros) ||
        !Array.isArray(child.itens) || !child.itens.length || child.itens.some((item) =>
          typeof item.descricao !== "string" || !item.descricao.trim() || !Number.isSafeInteger(item.quantidade) || item.quantidade <= 0 ||
          !Number.isFinite(item.valor_unitario) || !Number.isFinite(item.valor_total)))) {
      throw new Error("Dados necessários da comanda não estão disponíveis.");
    }
    const wrapDescription = (description) => {
      const lines = [];
      let line = "";
      for (const word of description.trim().split(/\s+/)) {
        const characters = Array.from(word);
        while (characters.length > 40) {
          if (line) lines.push(line);
          line = "";
          lines.push(characters.splice(0, 40).join(""));
        }
        const part = characters.join("");
        if (Array.from(line).length + (line ? 1 : 0) + characters.length > 40) {
          lines.push(line);
          line = "";
        }
        line += `${line ? " " : ""}${part}`;
      }
      if (line) lines.push(line);
      return lines;
    };
    const formatItems = (items) => {
      const headings = ["Lote", "Item", "Descrição", "Qtd.", "Valor unitário", "Valor total"];
      const rows = items.map((item) => [
        String(item.lot ?? "—").replace(/\s+/g, " "),
        String(item.number ?? "—").replace(/\s+/g, " "),
        wrapDescription(item.descricao),
        String(item.quantidade),
        money(item.valor_unitario),
        money(item.valor_total)
      ]);
      const widths = headings.map((heading, index) => rows.reduce((width, row) =>
        (index === 2 ? row[index] : [row[index]]).reduce((max, value) =>
          Math.max(max, Array.from(value).length), width), Array.from(heading).length));
      const formatRow = (values) => values.map((value, index) => {
        const padding = " ".repeat(widths[index] - Array.from(value).length);
        return index >= 3 ? padding + value : value + padding;
      }).join(" | ");
      return [
        formatRow(headings),
        widths.map((width) => "-".repeat(width)).join("-+-"),
        ...rows.flatMap((row) => row[2].map((description, index) =>
          formatRow(index ? ["", "", description, "", "", ""] : [row[0], row[1], description, row[3], row[4], row[5]])))
      ];
    };
    const list = $("orderSlips");
    list.replaceChildren();
    const section = document.createElement("section");
    section.className = "order-slip";
    const text = document.createElement("textarea");
    text.readOnly = true;
    text.setAttribute("aria-label", "Comandas de todos os fornecedores");
    text.setAttribute("wrap", "off");
    text.value = saved.subPedidosDetalhes.map((child) => [
      `COMANDA - ${child.fornecedor} — ${child.tipo_documento}`,
      `Pedido: ${child.id} (grupo ${saved.id})`,
      "Situação: Pendente de liberação",
      `Pregão: ${saved.tenderName || tender.name}`,
      `Número do pregão: ${tender.number || "Não informado"}`,
      `Departamento: ${saved.departmentName}`,
      `Desdobro(s): ${child.desdobros.join(", ")}`,
      `Local de entrega: ${window.OrderData.deliveryLocationLabel(location)}`,
      `Data de criação da comanda: ${createdDate.split("-").reverse().join("/")}`,
      "",
      "ITENS",
      ...formatItems(child.itens),
      "",
      `VALOR TOTAL: ${money(child.total)}`
    ].join("\n")).join("\n\n========================================\n\n");
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "btn btn-secondary btn-small";
    copy.textContent = "Copiar todas as comandas";
    const status = document.createElement("span");
    status.className = "field-hint";
    status.setAttribute("role", "status");
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(text.value);
        status.textContent = "Comandas copiadas.";
      } catch {
        text.focus();
        text.select();
        status.textContent = "Não foi possível copiar. O texto foi selecionado para cópia manual.";
      }
    });
    section.append(text, copy, status);
    list.appendChild(section);
    $("orderSlipsDialog").showModal();
  };
  $("closeOrderSlips").addEventListener("click", () => $("orderSlipsDialog").close());
  $("finishOrderSlips").addEventListener("click", () => $("orderSlipsDialog").close());
  $("orderForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("formError").textContent = "";
    $("submitOrder").disabled = true;
    $("deleteOrder").disabled = true;
    try {
      const desdobros = !exemption && editingOrder ? desdobroFields.read() : undefined;
      addComment();
      if (linkedOrder && !editingOrder && tenderExpired(tenderOption($("orderTender").value))) {
        throw new Error("Não é possível criar pedidos para um pregão expirado.");
      }
      const allRows = [...$("itemsBody").rows];
      let selectedRows = allRows;
      if (isBulkTenderOrder()) {
        const invalidQuantity = allRows.some((row) => {
          const value = row.querySelector(".item-quantity").value.trim();
          return value && (!Number.isInteger(Number(value)) || Number(value) < 0);
        });
        if (invalidQuantity) throw new Error("Informe as quantidades do pregão em números inteiros.");
        selectedRows = allRows.filter((row) => Number(row.querySelector(".item-quantity").value) > 0);
        if (!selectedRows.length) throw new Error("Informe a quantidade de ao menos um item.");
        
        const tender = tenderOption($("orderTender").value);
        const atas = Array.isArray(tender?.atas) ? tender.atas : [];
        const today = localDate();
        const expiredSupplierIds = new Set(atas.filter(ata => ata.expiresOn && ata.expiresOn <= today).map(ata => ata.supplierId));
        
        const hasExpiredAta = selectedRows.some((row) => {
          const item = availableItems.find((candidate) => candidate.id === row.querySelector(".item-catalog").value);
          return expiredSupplierIds.has(item?.supplierId);
        });
        if (hasExpiredAta) throw new Error("Não é permitido solicitar itens de fornecedores com ATA vencida.");
        
        const exceedsBalance = selectedRows.some((row) => {
          const item = availableItems.find((candidate) => candidate.id === row.querySelector(".item-catalog").value);
          return !item || !Number.isFinite(Number(item.available)) ||
            Number(row.querySelector(".item-quantity").value) > Number(item.available);
        });
        if (exceedsBalance) throw new Error("A quantidade solicitada não pode ultrapassar o saldo atual do pregão.");
        const invalidTenderItem = selectedRows.some((row) => {
          const item = availableItems.find((candidate) => candidate.id === row.querySelector(".item-catalog").value);
          return !item?.supplierCode || !Number.isFinite(Number(item.price));
        });
        if (invalidTenderItem) throw new Error("Regularize o fornecedor vencedor e o preço dos itens selecionados.");
      }
      const items = selectedRows.map((row, index) => ({
        codigo: index + 1,
        ...(linkedOrder ? { tenderItemId: row.querySelector(".item-catalog").value } : {}),
        ...(exemption ? { catalogItemId: row.querySelector(".item-catalog").value } : {}),
        ...(exemption && !editingOrder ? {
          lote: row.querySelector(".item-lot")?.value.trim() || "",
          numero: row.querySelector(".item-number")?.value.trim() || ""
        } : {}),
        descricao: itemDescription(row).trim(),
        quantidade: Number(row.querySelector(".item-quantity").value),
        quantidade_entregue: Number(row.querySelector(".item-delivered").value),
        valor_unitario: Number(row.querySelector(".item-price").value)
      }));
      if (!items.length || items.some((item) => !item.descricao || !Number.isSafeInteger(item.quantidade) || item.quantidade <= 0 ||
        !Number.isSafeInteger(item.quantidade_entregue) || item.quantidade_entregue < 0 || item.quantidade_entregue > item.quantidade ||
        !Number.isFinite(item.valor_unitario) || item.valor_unitario < 0)) {
        throw new Error("Informe quantidades inteiras: a quantidade entregue deve estar entre zero e a quantidade total.");
      }
      if (linkedOrder) {
        const winners = items.map((item) => availableItems.find((candidate) => candidate.id === item.tenderItemId)?.supplierCode);
        if (winners.some((code) => !code)) throw new Error("Regularize os vencedores dos itens da licitação.");
        if (editingOrder && new Set(winners).size !== 1) throw new Error("Cada pedido deve conter itens do mesmo fornecedor vencedor.");
      }
      const existing = orders.find((candidate) => candidate.id === editingId);
      if (editingId && !existing) throw new Error(`O pedido ${editingId} não foi encontrado.`);
      if (canEditOrderDepartment(existing) && !knownDepartments.some((department) => department.id === $("orderDepartment").value)) {
        throw new Error("Selecione um departamento disponível.");
      }
      const configurePickup = canConfigurePickup(existing);
      const pickupRequired = configurePickup ? $("pickupRequired").checked : Boolean(existing?.pickupRequired);
      let pickupLocation = pickupRequired ? existing?.pickupLocation || null : null;
      if (pickupRequired && configurePickup) {
        const cep = $("pickupCep").value.trim();
        const number = $("pickupNumber").value.trim();
        const name = $("pickupName").value.trim();
        const address = $("pickupAddress").value.trim();
        if (!name || !/^\d{8}$/.test(cep.replace(/\D/g, "")) || !/^\d{1,12}$/.test(number) || !address) {
          throw new Error("Informe o local, um CEP válido, o número e o endereço para a coleta.");
        }
        pickupLocation = {
          name, cep: window.OrderData.formatCep(cep), number, address,
          complement: $("pickupComplement").value.trim()
        };
      }
      const deliveryDeadline = $("deliveryDeadline").value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(deliveryDeadline)) throw new Error("Informe o prazo para entrega.");
      const orderDescription = editingId ? $("orderDescription").value.trim()
        : (exemption ? `Dispensa: ${items.map((item) => item.descricao).join(", ")}`
          : tenderLabel(tenderOption($("orderTender").value))).slice(0, 180);
      if (exemption) {
        const title = $("exemptionTitle").value.trim();
        if (!title || title.length > 180) throw new Error("Informe o título da contratação com até 180 caracteres.");
        const itemTypes = items.map((item) => availableItems.find((candidate) => candidate.id === item.catalogItemId)?.itemType);
        if (itemTypes.some((type) => !["material", "servico", "patrimonio"].includes(type))) {
          throw new Error("Não foi possível identificar o tipo de um item selecionado. Atualize o catálogo.");
        }
        const needsAF = itemTypes.some((type) => type === "material" || type === "patrimonio");
        const needsOS = itemTypes.includes("servico");
        const desdobrosAF = needsAF ? exemptionDesdobrosAF.read() : [];
        const desdobrosOS = needsOS ? exemptionDesdobrosOS.read() : [];
        const form = new FormData();
        form.append("order", JSON.stringify({
          data: $("orderDate").value, data_entrega: deliveryDeadline, descricao: orderDescription, titulo: title,
          departmentId: $("orderDepartment").value, deliveryLocationId: $("deliveryLocation").value,
          desdobrosAF, desdobrosOS, novos_comentarios: newComments.map((comment) => comment.texto), itens: items
        }));
        form.append("termo", $("exemptionTerm").files[0]);
        form.append("reserva", $("exemptionBudget").files[0]);
        form.append("demanda", $("exemptionDemand").files[0]);
        const saved = await request("/api/exemptions", { method: "POST", auth: true, body: form });
        window.alert(`Dispensa ${saved.id} enviada para avaliação.`);
        window.location.href = "pedidos.html";
        return;
      }
      if (linkedOrder && !editingId) {
        const itemTypes = items.map((item) => availableItems.find((candidate) => candidate.id === item.tenderItemId)?.itemType);
        if (itemTypes.some((type) => !["material", "servico", "patrimonio"].includes(type))) {
          throw new Error("Classifique os itens selecionados como material, serviço ou patrimônio no cadastro e confirme que a API está atualizada.");
        }
        const desdobrosAF = itemTypes.some((type) => type === "material" || type === "patrimonio") ? exemptionDesdobrosAF.read() : [];
        const desdobrosOS = itemTypes.includes("servico") ? exemptionDesdobrosOS.read() : [];
        const tender = tenderOption($("orderTender").value);
        const location = deliveryLocations.find((entry) => entry.id === $("deliveryLocation").value);
        const saved = await request("/api/order-groups", { method: "POST", auth: true, body: JSON.stringify({
          data: $("orderDate").value, data_entrega: deliveryDeadline, descricao: orderDescription,
          tenderId: $("orderTender").value, departmentId: $("orderDepartment").value,
          deliveryLocationId: $("deliveryLocation").value, desdobrosAF, desdobrosOS, novos_comentarios: newComments.map((comment) => comment.texto), itens: items
        }) });
        const createdDate = localDate();
        resetForm();
        try {
          showOrderSlips(saved, tender, location, createdDate);
        } catch (error) {
          $("formError").textContent = `Pedido ${saved.id} criado, mas não foi possível gerar as comandas: ${error.message}`;
        }
        return;
      }
      const supplierName = $("supplier").value.trim();
      const documentValue = $("supplierDocument").value.trim();
      let supplierCode = "";
      if (linkedOrder) {
        supplierCode = currentSupplierCode;
        if (!supplierCode) throw new Error("Selecione itens com fornecedor vencedor cadastrado.");
      } else if (existing && existing.codigo_fornecedor) {
        supplierCode = existing.codigo_fornecedor;
      } else if (documentValue) {
        supplierCode = await supplierCodeFromDocument(documentValue);
      } else {
        throw new Error("Não foi possível identificar o fornecedor. Verifique o cadastro vinculado.");
      }
      const order = {
        versao: existing?.versao,
        data: $("orderDate").value,
        data_entrega: deliveryDeadline,
        descricao: orderDescription,
        fornecedor: supplierName,
        codigo_fornecedor: supplierCode,
        cnpj_fornecedor: existing && supplierCode === existing.codigo_fornecedor ? normalizeTaxDocument(existing.cnpj_fornecedor) : "",
        AF: $("afNumber").value.trim(),
        tipo_documento: $("documentType").value,
        pickupRequired,
        pickupLocation,
        desdobros,
        deliveryLocationId: $("deliveryLocation").value || existing?.deliveryLocationId || "",
        ...(linkedOrder ? { tenderId: $("orderTender").value, departmentId: $("orderDepartment").value }
          : canEditOrderDepartment(existing) ? { departmentId: $("orderDepartment").value } : {}),
        novos_comentarios: newComments.map((comment) => comment.texto),
        itens: items
      };
      if (!order.data || !order.descricao || !order.fornecedor) throw new Error("Informe a data, a descrição e o fornecedor.");
      const saved = await saveOrder(order, editingId);
      window.alert(`Pedido ${window.OrderData.orderLabel(saved)} salvo com sucesso.`);
      if (editingId) window.location.href = "pedidos.html";
      else {
        orders.push(saved);
        resetForm();
      }
    } catch (error) {
      $("formError").textContent = error.message || "Não foi possível salvar o pedido.";
    } finally {
      $("submitOrder").disabled = false;
      $("deleteOrder").disabled = false;
    }
  });

  const updateEstimatedDeadline = () => {
    $("deliveryDeadline").value = estimateDeadline($("orderDate").value);
  };
  $("orderDate").addEventListener("input", updateEstimatedDeadline);
  $("orderDate").addEventListener("change", updateEstimatedDeadline);
  initialize();
})();
